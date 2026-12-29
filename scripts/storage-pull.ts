/**
 * Copies what was edited on the site from Azure Storage into content/: notes and ratings into owner.json,
 * and the guides into guides.json.
 *
 *   npm run backup   # this, and `npm run profile:snapshot`
 *
 * Changes only those files. Commit them to keep the backup.
 */
import { isDeepStrictEqual } from 'node:util';
import { connectionString, existingTables, readTable, readTables } from './lib/azure';
import { fromGuideRows, GUIDES_TABLE, loadGuides, saveGuides } from './lib/guides';
import { loadOwner, saveOwner } from './lib/owner';
import { pullEdits } from './lib/storage';

const connection = connectionString();
const report = (file: string, changed: string[]) =>
  console.log(changed.length ? `✔ Updated ${changed.length} in ${file}:\n  ${changed.join('\n  ')}` : `✔ ${file} already has every edit`);

const owner = loadOwner();
const changed = pullEdits(owner, await readTables(connection));
if (changed.length) saveOwner(owner);
report('owner.json', changed);

const tables = await existingTables(connection);
if (tables.has(GUIDES_TABLE)) {
  const before = loadGuides();
  const after = fromGuideRows(await readTable(connection, GUIDES_TABLE, tables));
  const slugs = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((s) => !isDeepStrictEqual(before[s], after[s]));
  if (slugs.length) saveGuides(after);
  report('guides.json', slugs);
}
