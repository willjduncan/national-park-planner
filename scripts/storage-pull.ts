/**
 * Copies notes and ratings edited in the app from Azure Storage into content/owner.json.
 *
 *   npm run storage:pull
 *
 * Changes only that file. Run `npm run profile:snapshot` as well to update the copy built into the site.
 */
import { connectionString, readTables } from './lib/azure';
import { loadOwner, saveOwner } from './lib/owner';
import { pullEdits } from './lib/storage';

const owner = loadOwner();
const changed = pullEdits(owner, await readTables(connectionString()));
if (changed.length) saveOwner(owner);
console.log(changed.length ? `✔ Updated ${changed.length} in owner.json:\n  ${changed.join('\n  ')}` : '✔ owner.json already has every edit');
