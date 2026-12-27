/**
 * Copies content/owner.json and the web photos into Azure Storage.
 *
 *   npm run storage:import             # dry run: shows what would change
 *   npm run storage:import -- --apply  # does it, then reads everything back and compares
 *
 * Safe to run again: ids are kept, and photos already there are skipped. It never deletes, except that
 * `--remove-outings` takes out outings that are no longer in owner.json. The dry run names them.
 * It does replace rows with what's in owner.json, so stop using it once the app can edit them.
 * Reads STORAGE_CONNECTION from the environment, or from api/src/Api/local.settings.json.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { TableClient, TableServiceClient } from '@azure/data-tables';
import { BlobServiceClient } from '@azure/storage-blob';
import sharp from 'sharp';
import { loadOwner } from './lib/owner';
import type { OwnerProfile } from './lib/schema';
import { fromRows, tableNames, toRows, type PhotoFile, type Row, type Rows } from './lib/storage';
import { isImage, photoId, srcRoot, webRoot, WIDTHS } from './photos';

const root = join(import.meta.dirname, '..');
const { values } = parseArgs({ options: { apply: { type: 'boolean', default: false }, 'remove-outings': { type: 'boolean', default: false } } });

function fail(message: string): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

const settingsFile = join(root, 'api/src/Api/local.settings.json');
const connection: string | undefined =
  process.env.STORAGE_CONNECTION ??
  (existsSync(settingsFile) ? JSON.parse(readFileSync(settingsFile, 'utf8')).Values?.STORAGE_CONNECTION : undefined);
if (!connection) fail('STORAGE_CONNECTION is not set');

async function eachOf<T>(items: T[], atOnce: number, work: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(Array.from({ length: atOnce }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
  }));
}

const service = TableServiceClient.fromConnectionString(connection);
const container = BlobServiceClient.fromConnectionString(connection).getContainerClient('photos');
const existingTables = new Set<string>();
for await (const t of service.listTables()) existingTables.add(t.name!);

async function readRows(name: string): Promise<Row[]> {
  if (!existingTables.has(name)) return [];
  const found: Row[] = [];
  for await (const e of TableClient.fromConnectionString(connection!, name).listEntities()) {
    const { etag: _, timestamp: __, ...columns } = e;
    found.push(columns as Row);
  }
  return found;
}
const readAll = async () => Object.fromEntries(await Promise.all(tableNames.map(async (n) => [n, await readRows(n)]))) as Rows;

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

const [before, blobsBefore] = await Promise.all([readAll(), readBlobs()]);
const rows = toRows(owner, (place, id) => files.get(`${place}/${id}`)!, before, randomUUID);
const userId = rows.Handles[0].userId as string;
const uploads = rows.Photos.flatMap((p) =>
  WIDTHS.map((w) => {
    const path = webFile(p.placeId as string, photoId(p.originalName as string), w);
    return { path, size: statSync(path).size, blob: `${userId}/${p.rowKey}-${w}.webp` };
  }),
);
const toUpload = uploads.filter((u) => blobsBefore.get(u.blob) !== u.size);

for (const name of tableNames) {
  const old = new Map(before[name].map((r) => [`${r.partitionKey}|${r.rowKey}`, r]));
  const added = rows[name].filter((r) => !old.has(`${r.partitionKey}|${r.rowKey}`)).length;
  const changed = rows[name].filter((r) => {
    const o = old.get(`${r.partitionKey}|${r.rowKey}`);
    return o && !isDeepStrictEqual({ ...o }, r);
  }).length;
  const extra = before[name].length - (rows[name].length - added);
  console.log(`  ${name}: ${existingTables.has(name) ? '' : 'new table, '}${added} to add, ${changed} to change${extra ? `, ${extra} in storage but not in owner.json${name === 'Outings' ? '' : ' (left alone)'}` : ''}`);
}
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
  if (!existingTables.has(name)) await service.createTable(name);
  existingTables.add(name);
  const table = TableClient.fromConnectionString(connection, name);
  await eachOf(rows[name], 12, async (r) => void (await table.upsertEntity(r, 'Replace')));
}

if (values['remove-outings']) {
  const table = TableClient.fromConnectionString(connection, 'Outings');
  for (const o of oldOutings) await table.deleteEntity(o.partitionKey, o.rowKey);
}

// Read it all back and compare.
const [after, blobsAfter] = await Promise.all([readAll(), readBlobs()]);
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
for (const u of uploads) if (blobsAfter.get(u.blob) !== u.size) problems.push(`${u.blob} is missing or the wrong size`);
if (problems.length) fail(`${problems.length} problem(s):\n  ${problems.slice(0, 20).join('\n  ')}`);
console.log(`✔ Storage matches owner.json: ${got.visits.length} visits, ${got.outings.length} outings, ${after.Photos.length} photos, ${blobsAfter.size} files`);
