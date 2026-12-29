/**
 * Copies content/owner.json and the web photos into Azure Storage, and adds guides from content/guides.json that
 * storage doesn't have. It never changes a guide already there: those are edited on the site.
 *
 *   npm run storage:import             # dry run: shows what would change
 *   npm run storage:import -- --apply  # does it, then reads everything back and compares
 *
 * Safe to run again: ids are kept, and photos already there are skipped. It never deletes, except that
 * `--remove-outings` takes out outings that are no longer in owner.json. The dry run names them.
 * It stops if notes or ratings edited on the site aren't in owner.json yet. `npm run backup` copies them there.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { TableClient } from '@azure/data-tables';
import { BlobServiceClient } from '@azure/storage-blob';
import sharp from 'sharp';
import { connectionString, existingTables, fail, readTable, readTables, tableOptions } from './lib/azure';
import { GUIDES_TABLE, loadGuides, newGuideRows } from './lib/guides';
import { loadOwner } from './lib/owner';
import type { OwnerProfile } from './lib/schema';
import { fromRows, keepEdits, tableNames, toRows, type PhotoFile } from './lib/storage';
import { isImage, photoId, srcRoot, webRoot, WIDTHS } from './photos';

const { values } = parseArgs({ options: { apply: { type: 'boolean', default: false }, 'remove-outings': { type: 'boolean', default: false } } });

const connection = connectionString();

async function eachOf<T>(items: T[], atOnce: number, work: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(Array.from({ length: atOnce }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
  }));
}

const container = BlobServiceClient.fromConnectionString(connection).getContainerClient('photos');
const tables = await existingTables(connection);

async function readBlobs() {
  const sizes = new Map<string, number>();
  if (await container.exists()) for await (const b of container.listBlobsFlat()) sizes.set(b.name, b.properties.contentLength ?? 0);
  return sizes;
}

// What should be there.
const owner = loadOwner();
const webFile = (place: string, id: string, width: number) => join(webRoot, place, `${id}-${width}.webp`);
const files = new Map<string, PhotoFile>();
await eachOf(owner.visits.filter((v) => v.photos.length), 8, async (v) => {
  const originals = new Map(readdirSync(join(srcRoot, v.place)).filter(isImage).map((f) => [photoId(f), f]));
  for (const id of v.photos) {
    const originalName = originals.get(id) ?? fail(`${v.place}: no original for ${id} in photos-src/`);
    if (WIDTHS.some((w) => !existsSync(webFile(v.place, id, w)))) fail(`${v.place}/${id} hasn't been resized. Run \`npm run photos\`.`);
    const { width, height, exif, xmp, iptc } = await sharp(webFile(v.place, id, 1600)).metadata();
    if (exif || xmp || iptc) fail(`${v.place}/${id} still has metadata`);
    files.set(`${v.place}/${id}`, { width, height, originalName });
  }
});

const [before, blobsBefore] = await Promise.all([readTables(connection), readBlobs()]);
const rows = toRows(owner, (place, id) => files.get(`${place}/${id}`)!, before, randomUUID);
const lost = keepEdits(rows, before);
if (lost.length) fail(`These were edited on the site, and owner.json doesn't have the edits. Run \`npm run backup\` first.\n  ${lost.join('\n  ')}`);
const userId = rows.Handles[0].userId as string;
const uploads = rows.Photos.flatMap((p) =>
  WIDTHS.map((w) => {
    const path = webFile(p.placeId as string, photoId(p.originalName as string), w);
    return { path, size: statSync(path).size, blob: `${userId}/${p.rowKey}-${w}.webp` };
  }),
);
const toUpload = uploads.filter((u) => blobsBefore.get(u.blob) !== u.size);

for (const name of tableNames) {
  // Accounts are linked with `npm run identity:link`.
  if (name === 'Identities') continue;
  const old = new Map(before[name].map((r) => [`${r.partitionKey}|${r.rowKey}`, r]));
  const added = rows[name].filter((r) => !old.has(`${r.partitionKey}|${r.rowKey}`)).length;
  const changed = rows[name].filter((r) => {
    const o = old.get(`${r.partitionKey}|${r.rowKey}`);
    return o && !isDeepStrictEqual({ ...o }, r);
  }).length;
  const extra = before[name].length - (rows[name].length - added);
  console.log(`  ${name}: ${tables.has(name) ? '' : 'new table, '}${added} to add, ${changed} to change${extra ? `, ${extra} in storage but not in owner.json${name === 'Outings' ? '' : ' (left alone)'}` : ''}`);
}
const newGuides = newGuideRows(loadGuides(), await readTable(connection, GUIDES_TABLE, tables));
console.log(`  ${GUIDES_TABLE}: ${tables.has(GUIDES_TABLE) ? '' : 'new table, '}${newGuides.length} to add${newGuides.length ? `: ${newGuides.map((g) => g.rowKey).join(', ')}` : ''}`);
const keptOutings = new Set(rows.Outings.map((r) => r.rowKey));
const oldOutings = before.Outings.filter((r) => r.partitionKey === userId && !keptOutings.has(r.rowKey));
for (const o of oldOutings) {
  console.log(`  ${values['remove-outings'] ? 'remove' : 'not in owner.json (--remove-outings takes it out)'}: ${o.excursionId} ${o.date ?? o.year}`);
}
const mb = toUpload.reduce((sum, u) => sum + u.size, 0) / 1e6;
console.log(`  photos: ${toUpload.length} of ${uploads.length} files to upload (${mb.toFixed(0)} MB)`);
if (!values.apply) {
  console.log('Dry run, nothing changed. Add --apply to do it.');
  process.exit(0);
}

// Photos first, so no row ever points to a missing file.
// "blob" lets anyone open a photo by its address, but not list them.
await container.createIfNotExists({ access: 'blob' });
let sent = 0;
await eachOf(toUpload, 12, async ({ path, blob }) => {
  await container.getBlockBlobClient(blob).uploadFile(path, {
    blobHTTPHeaders: { blobContentType: 'image/webp', blobCacheControl: 'public, max-age=31536000, immutable' },
  });
  if (++sent % 200 === 0) console.log(`  ${sent} of ${toUpload.length} uploaded`);
});

for (const name of tableNames) {
  const table = TableClient.fromConnectionString(connection, name, tableOptions(connection));
  if (!tables.has(name)) await table.createTable();
  await eachOf(rows[name], 12, async (r) => void (await table.upsertEntity(r, 'Replace')));
}

const guidesTable = TableClient.fromConnectionString(connection, GUIDES_TABLE, tableOptions(connection));
if (!tables.has(GUIDES_TABLE)) await guidesTable.createTable();
// Create, not upsert: if one was added on the site just now, keep that one.
await eachOf(newGuides, 12, async (g) => void (await guidesTable.createEntity(g)));

if (values['remove-outings']) {
  const table = TableClient.fromConnectionString(connection, 'Outings', tableOptions(connection));
  for (const o of oldOutings) await table.deleteEntity(o.partitionKey, o.rowKey);
}

// Read it all back and compare.
const [after, blobsAfter] = await Promise.all([readTables(connection), readBlobs()]);
const guidesAfter = new Map((await readTable(connection, GUIDES_TABLE)).map((g) => [g.rowKey, g.sections]));
const sorted = (o: OwnerProfile) => ({
  ...o,
  visits: o.visits.toSorted((a, b) => a.place.localeCompare(b.place)),
  outings: o.outings.toSorted((a, b) => a.excursion.localeCompare(b.excursion) || a.year - b.year),
});
const problems: string[] = [];
const [want, got] = [sorted(owner), sorted(fromRows(after, photoId))];
if (want.handle !== got.handle || want.displayName !== got.displayName) problems.push('the profile differs');
if (want.visits.length !== got.visits.length || want.outings.length !== got.outings.length) problems.push('a visit or outing is missing or extra');
want.visits.forEach((v, i) => isDeepStrictEqual(v, got.visits[i]) || problems.push(`visit ${v.place} differs`));
want.outings.forEach((o, i) => isDeepStrictEqual(o, got.outings[i]) || problems.push(`outing ${o.excursion} ${o.year} differs`));
for (const g of newGuides) if (guidesAfter.get(g.rowKey) !== g.sections) problems.push(`the guide to ${g.rowKey} differs`);
for (const u of uploads) if (blobsAfter.get(u.blob) !== u.size) problems.push(`${u.blob} is missing or the wrong size`);
if (problems.length) fail(`${problems.length} problem(s):\n  ${problems.slice(0, 20).join('\n  ')}`);
console.log(`✔ Storage matches owner.json: ${got.visits.length} visits, ${got.outings.length} outings, ${after.Photos.length} photos, ${blobsAfter.size} files`);
