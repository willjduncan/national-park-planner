/**
 * Copies what was changed on the site from Azure Storage into content/: outings and visits into owner.json,
 * excursions into excursions.json, and links and tips into tips.json.
 *
 *   npm run backup   # this, and `npm run profile:snapshot`
 *
 * Changes only those files. Commit them to keep the backup.
 */
import { isDeepStrictEqual } from 'node:util';
import { connectionString, existingTables, readTable, readTables } from './lib/azure';
import { EXCURSIONS_TABLE, fromExcursionRows, loadExcursions, mergeExcursions, saveExcursions } from './lib/excursions';
import { loadOwner, publishedVisits, saveOwner } from './lib/owner';
import { addOutingIds, pullEdits } from './lib/storage';
import { fromTipRows, loadTips, mergeTips, saveTips, TIPS_TABLE } from './lib/tips';

const connection = connectionString();
const report = (file: string, changed: string[]) =>
  console.log(changed.length ? `✔ Updated ${changed.length} in ${file}:\n  ${changed.join('\n  ')}` : `✔ ${file} already has every edit`);

const owner = loadOwner();
const rows = await readTables(connection);
const withoutId = addOutingIds(owner, rows);
const changed = pullEdits(owner, rows, publishedVisits());
if (changed.length || withoutId) saveOwner(owner);
report('owner.json', changed);

const tables = await existingTables(connection);
/** The keys that aren't the same in both. */
const differing = (a: Record<string, unknown>, b: Record<string, unknown>) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !isDeepStrictEqual(a[k], b[k]));

if (tables.has(EXCURSIONS_TABLE)) {
  const before = loadExcursions();
  const after = mergeExcursions(before, fromExcursionRows(await readTable(connection, EXCURSIONS_TABLE, tables)));
  const slugs = differing(before, after);
  if (slugs.length) saveExcursions(after);
  report('excursions.json', slugs);
}
if (tables.has(TIPS_TABLE)) {
  const before = loadTips();
  const after = mergeTips(before, fromTipRows(await readTable(connection, TIPS_TABLE, tables)));
  const slugs = differing(before, after);
  if (slugs.length) saveTips(after);
  report('tips.json', slugs);
}
