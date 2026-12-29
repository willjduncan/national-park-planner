/** Guides to parks and excursions: content/guides.json, and rows in Azure Table Storage. */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GuidesSchema, type Guides } from './schema';
import type { Row } from './storage';

const guidesFile = join(import.meta.dirname, '../../content/guides.json');
export const GUIDES_TABLE = 'Guides';
const PARTITION = 'guide';

export const loadGuides = (): Guides => GuidesSchema.parse(JSON.parse(readFileSync(guidesFile, 'utf8')));

/** Sorted, so that a change shows up in git as only that change. */
export function saveGuides(guides: Guides): void {
  const sorted = Object.fromEntries(Object.entries(guides).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(guidesFile, `${JSON.stringify(GuidesSchema.parse(sorted), null, 2)}\n`);
}

/** Leaves out emptied guides, whose rows stay so that an import doesn't bring them back. */
export const fromGuideRows = (rows: Row[]): Guides =>
  Object.fromEntries(rows.map((r) => [r.rowKey, JSON.parse(r.sections as string)] as const).filter(([, sections]) => sections.length > 0));

/** Rows for guides that storage doesn't have yet. The rest are edited on the site, so storage has the latest. */
export function newGuideRows(guides: Guides, existing: Row[]): Row[] {
  const known = new Set(existing.map((r) => r.rowKey));
  return Object.entries(guides)
    .filter(([slug]) => !known.has(slug))
    .map(([slug, sections]) => ({ partitionKey: PARTITION, rowKey: slug, sections: JSON.stringify(sections) }));
}
