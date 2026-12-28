/**
 * Connects the storage scripts to Azure.
 * Reads STORAGE_CONNECTION from the environment, or from api/src/Api/local.settings.json.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TableClient, TableServiceClient } from '@azure/data-tables';
import { tableNames, type Row, type Rows } from './storage';

const settingsFile = join(import.meta.dirname, '../../api/src/Api/local.settings.json');

export function fail(message: string): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

export function connectionString(): string {
  const connection: string | undefined =
    process.env.STORAGE_CONNECTION ??
    (existsSync(settingsFile) ? JSON.parse(readFileSync(settingsFile, 'utf8')).Values?.STORAGE_CONNECTION : undefined);
  return connection || fail('STORAGE_CONNECTION is not set');
}

// Plain http is only for Azurite, the local stand-in for Azure Storage.
export const tableOptions = (connection: string) => ({ allowInsecureConnection: connection.includes('http://127.0.0.1') });

export async function existingTables(connection: string): Promise<Set<string>> {
  const names = new Set<string>();
  for await (const t of TableServiceClient.fromConnectionString(connection, tableOptions(connection)).listTables()) names.add(t.name!);
  return names;
}

/** Every row of every table. A table that doesn't exist yet has none. */
export async function readTables(connection: string): Promise<Rows> {
  const existing = await existingTables(connection);
  const read = async (name: string): Promise<Row[]> => {
    if (!existing.has(name)) return [];
    const found: Row[] = [];
    for await (const e of TableClient.fromConnectionString(connection, name, tableOptions(connection)).listEntities()) {
      const { etag: _, timestamp: __, ...columns } = e;
      found.push(columns as Row);
    }
    return found;
  };
  return Object.fromEntries(await Promise.all(tableNames.map(async (n) => [n, await read(n)]))) as Rows;
}
