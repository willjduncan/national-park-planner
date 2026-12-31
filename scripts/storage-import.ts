/**
 * Copies content/owner.json into Azure Storage, with any photos that are missing there, and adds tips written by hand in
 * content/tips.json, giving each an id there, and excursions marked `unsent` in content/excursions.json.
 * It never changes a tip or excursion already in storage: those are edited on the site.
 *
 *   npm run storage:import             # dry run: shows what would change
 *   npm run storage:import -- --apply  # does it, then reads everything back and compares
 *
 * Safe to run again: ids are kept, and photos already there are skipped. It never deletes: do that on the site.
 * Into empty storage, it restores everything, with the photos from photos-web/.
 * It stops if owner.json lacks something that was added, changed or deleted on the site. `npm run backup` copies that there.
 */
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { TableClient } from '@azure/data-tables';
import { connectionString, existingTables, fail, readTable, readTables, tableOptions } from './lib/azure';
import { EXCURSIONS_TABLE, fromExcursionRows, loadExcursions, saveExcursions, sent, toExcursionRows } from './lib/excursions';
import { loadOwner, publishedVisits, saveOwner } from './lib/owner';
import { blobSizes, eachOf, localSize, photoContainer, photoFiles } from './lib/photos';
import type { OwnerProfile, Tips } from './lib/schema';
import { addOutingIds, fromRows, keepEditedAt, pullEdits, tableNames, toRows } from './lib/storage';
import { addIds, dropIds, fromTipRows, loadTips, saveTips, TIPS_TABLE, toTipRows } from './lib/tips';

const { values } = parseArgs({ options: { apply: { type: 'boolean', default: false } } });

const connection = connectionString();

const container = photoContainer(connection);
const tables = await existingTables(connection);

// What should be there.
const owner = loadOwner();
const [before, blobsBefore] = await Promise.all([readTables(connection), blobSizes(container)]);
/** Nothing of the owner's is there, so nothing can have been deleted on the site. */
const restoring = !before.Handles.some((h) => h.partitionKey === owner.handle);
addOutingIds(owner, before);
const missing = restoring ? [] : pullEdits(structuredClone(owner), before, publishedVisits());
if (missing.length) fail(`These were changed on the site, and owner.json doesn't have the changes. Run \`npm run backup\` first.\n  ${missing.join('\n  ')}`);
const rows = toRows(owner, before, randomUUID);
keepEditedAt(rows, before);
owner.outings.forEach((o, i) => (o.id = rows.Outings[i].rowKey));
const userId = rows.Handles[0].userId as string;
const files = photoFiles(owner.photos, userId);
const toUpload = files.filter((f) => !blobsBefore.has(f.blob));
const lost = toUpload.filter((f) => !localSize(f.path));
if (lost.length) fail(`${lost.length} photo file(s) are neither in storage nor in photos-web/:\n  ${lost.slice(0, 20).map((f) => f.blob).join('\n  ')}`);

/** Only what differs is written, so an edit made on the site meanwhile is safe unless it's in the same row. */
const toWrite = new Map(tableNames.map((name) => {
  const old = new Map(before[name].map((r) => [`${r.partitionKey}|${r.rowKey}`, r]));
  const differs = rows[name].filter((r) => !isDeepStrictEqual({ ...old.get(`${r.partitionKey}|${r.rowKey}`) }, r));
  const added = differs.filter((r) => !old.has(`${r.partitionKey}|${r.rowKey}`)).length;
  const extra = before[name].length - (rows[name].length - added);
  // Accounts are linked with `npm run identity:link`.
  if (name !== 'Identities') {
    console.log(`  ${name}: ${tables.has(name) ? '' : 'new table, '}${added} to add, ${differs.length - added} to change${extra ? `, ${extra} in storage but not in owner.json (left alone)` : ''}`);
  }
  return [name, differs];
}));
const tipRowsBefore = await readTable(connection, TIPS_TABLE, tables);
const tips = addIds(loadTips(), randomUUID);
const tipIds = restoring ? Object.values(tips.tips).flatMap((list) => list.map((t) => t.id!)) : tips.added;
const newTips = toTipRows(tips.tips, tipIds, tipRowsBefore, userId, new Date().toISOString());
console.log(`  ${TIPS_TABLE}: ${tables.has(TIPS_TABLE) ? '' : 'new table, '}${newTips.length} to add`);
for (const t of newTips) console.log(`    ${t.partitionKey}: ${t.kind}, ${t.category}, ${t.linkName ?? t.text}`);
const storedExcursions = new Set((await readTable(connection, EXCURSIONS_TABLE, tables)).map((r) => r.rowKey));
const excursions = loadExcursions();
const newExcursions = Object.fromEntries(Object.entries(excursions).filter(([, e]) => e.unsent || !storedExcursions.size));
const taken = Object.keys(newExcursions).filter((slug) => storedExcursions.has(slug));
if (taken.length) fail(`Already on the site, so edit them there and take them out of excursions.json: ${taken.join(', ')}`);
console.log(`  ${EXCURSIONS_TABLE}: ${tables.has(EXCURSIONS_TABLE) ? '' : 'new table, '}${Object.keys(newExcursions).length} to add`);
const mb = toUpload.reduce((sum, f) => sum + localSize(f.path)!, 0) / 1e6;
console.log(`  photos: ${toUpload.length} of ${files.length} files to upload (${mb.toFixed(0)} MB)`);
if (!values.apply) {
  console.log('Dry run, nothing changed. Add --apply to do it.');
  process.exit(0);
}

// Photos first, so no row ever points to a missing file.
// "blob" lets anyone open a photo by its address, but not list them.
await container.createIfNotExists({ access: 'blob' });
let uploaded = 0;
await eachOf(toUpload, 12, async ({ path, blob }) => {
  await container.getBlockBlobClient(blob).uploadFile(path, {
    blobHTTPHeaders: { blobContentType: 'image/webp', blobCacheControl: 'public, max-age=31536000, immutable' },
  });
  if (++uploaded % 200 === 0) console.log(`  ${uploaded} of ${toUpload.length} uploaded`);
});

// Before the outings that are on them.
const excursionsTable = TableClient.fromConnectionString(connection, EXCURSIONS_TABLE, tableOptions(connection));
if (!tables.has(EXCURSIONS_TABLE)) await excursionsTable.createTable();
// Replace, so that a run that stopped halfway can be repeated.
await eachOf(toExcursionRows(newExcursions, userId, new Date().toISOString()), 12, async (r) => void (await excursionsTable.upsertEntity(r, 'Replace')));
saveExcursions(sent(excursions));

for (const name of tableNames) {
  const table = TableClient.fromConnectionString(connection, name, tableOptions(connection));
  if (!tables.has(name)) await table.createTable();
  await eachOf(toWrite.get(name)!, 12, async (r) => void (await table.upsertEntity(r, 'Replace')));
}

const tipsTable = TableClient.fromConnectionString(connection, TIPS_TABLE, tableOptions(connection));
if (!tables.has(TIPS_TABLE)) await tipsTable.createTable();
const created = new Set<string>();
try {
  await eachOf(newTips, 12, async (t) => {
    await tipsTable.createEntity(t);
    created.add(t.rowKey);
  });
} finally {
  // If it stopped halfway, only the ones that made it keep their id, so the next run adds the rest.
  if (created.size) saveTips(dropIds(tips.tips, new Set(tips.added.filter((id) => !created.has(id)))));
}

saveOwner(owner); // With the ids of new outings.

// Read it all back and compare.
const [after, blobsAfter] = await Promise.all([readTables(connection), blobSizes(container)]);
const excursionsAfter = fromExcursionRows(await readTable(connection, EXCURSIONS_TABLE));
const tipsAfter = fromTipRows(await readTable(connection, TIPS_TABLE));
const sorted = (o: OwnerProfile) => ({
  ...o,
  visits: o.visits.toSorted((a, b) => a.place.localeCompare(b.place)),
  outings: o.outings.toSorted((a, b) => a.excursion.localeCompare(b.excursion) || a.year - b.year),
});
const problems: string[] = [];
const [want, got] = [sorted(owner), sorted(fromRows(after))];
if (want.handle !== got.handle || want.displayName !== got.displayName) problems.push('the profile differs');
if (want.visits.length !== got.visits.length || want.outings.length !== got.outings.length) problems.push('a visit or outing is missing or extra');
want.visits.forEach((v, i) => isDeepStrictEqual(v, got.visits[i]) || problems.push(`visit ${v.place} differs`));
want.outings.forEach((o, i) => isDeepStrictEqual(o, got.outings[i]) || problems.push(`outing ${o.excursion} ${o.year} differs`));
if (!isDeepStrictEqual(want.photos, got.photos)) problems.push('the photos differ');
for (const [slug, e] of Object.entries(sent(newExcursions))) if (!isDeepStrictEqual(excursionsAfter[slug], e)) problems.push(`${slug} differs`);
for (const t of newTips) {
  const find = (all: Tips) => all[t.partitionKey]?.find((x) => x.id === t.rowKey);
  if (!isDeepStrictEqual(find(tipsAfter), find(tips.tips))) problems.push(`a tip on ${t.partitionKey} differs`);
}
for (const f of files) if (!blobsAfter.has(f.blob)) problems.push(`${f.blob} is missing`);
for (const f of toUpload) if (blobsAfter.get(f.blob) !== localSize(f.path)) problems.push(`${f.blob} is the wrong size`);
if (problems.length) fail(`${problems.length} problem(s):\n  ${problems.slice(0, 20).join('\n  ')}`);
console.log(`✔ Storage matches owner.json: ${got.visits.length} visits, ${got.outings.length} outings, ${after.Photos.length} photos, ${blobsAfter.size} files`);
