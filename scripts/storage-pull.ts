/**
 * Copies what was changed on the site from Azure Storage into content/: outings and visits into owner.json,
 * and links and tips into tips.json.
 *
 *   npm run backup   # this, and `npm run profile:snapshot`
 *
 * Changes only those files. Commit them to keep the backup.
 */
import { isDeepStrictEqual } from 'node:util';
import { connectionString, existingTables, readTable, readTables } from './lib/azure';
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
if (tables.has(TIPS_TABLE)) {
  const before = loadTips();
  const after = mergeTips(before, fromTipRows(await readTable(connection, TIPS_TABLE, tables)));
  const slugs = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((s) => !isDeepStrictEqual(before[s], after[s]));
  if (slugs.length) saveTips(after);
  report('tips.json', slugs);
}
