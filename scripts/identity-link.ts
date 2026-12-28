/**
 * Links a sign-in to the owner's profile, so it can edit it. The site shows the ID after signing in.
 *
 *   npm run identity:link -- <sign-in ID>            # dry run
 *   npm run identity:link -- <sign-in ID> --apply
 */
import { parseArgs } from 'node:util';
import { TableClient } from '@azure/data-tables';
import { connectionString, fail, readTables, tableOptions } from './lib/azure';
import { loadOwner } from './lib/owner';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { provider: { type: 'string', default: 'github' }, apply: { type: 'boolean', default: false } },
});
const [id] = positionals;
if (positionals.length !== 1 || !/^[\w.|-]{1,128}$/.test(id)) fail('Give the sign-in ID the site shows');

const connection = connectionString();
const { handle } = loadOwner();
const { Handles, Identities } = await readTables(connection);
const userId = Handles.find((h) => h.partitionKey === handle)?.userId ?? fail(`No one in storage has the handle ${handle}`);

const linked = Identities.filter((i) => i.userId === userId).map((i) => `${i.partitionKey} ${i.rowKey}`);
console.log(`${handle} is linked to: ${linked.join(', ') || 'nothing yet'}`);
const existing = Identities.find((i) => i.partitionKey === values.provider && i.rowKey === id);
if (existing) {
  if (existing.userId !== userId) fail('That sign-in is linked to someone else');
  console.log('✔ Already linked, nothing to do');
} else if (values.apply) {
  await TableClient.fromConnectionString(connection, 'Identities', tableOptions(connection)).createEntity({
    partitionKey: values.provider,
    rowKey: id,
    userId,
  });
  console.log(`✔ Linked ${values.provider} ${id} to ${handle}`);
} else {
  console.log(`Would link ${values.provider} ${id} to ${handle}. Dry run, nothing changed. Add --apply to do it.`);
}
