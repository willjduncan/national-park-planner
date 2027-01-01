/** The hikes, tours and other things there are to do: content/excursions.json, and rows in Azure Table Storage. */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ExcursionsSchema, type Excursions } from './schema';
import type { Row } from './storage';

const file = join(import.meta.dirname, '../../content/excursions.json');
export const EXCURSIONS_TABLE = 'Excursions';

export const loadExcursions = (): Excursions => ExcursionsSchema.parse(JSON.parse(readFileSync(file, 'utf8')));

/** Sorted, so that a change shows up in git as only that change. */
export function saveExcursions(excursions: Excursions): void {
  const sorted = Object.fromEntries(Object.entries(excursions).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(file, `${JSON.stringify(ExcursionsSchema.parse(sorted), null, 2)}\n`);
}

/** Without the mark on ones that aren't in storage yet. */
export const sent = (excursions: Excursions): Excursions =>
  Object.fromEntries(Object.entries(excursions).map(([slug, { unsent: _, ...e }]) => [slug, e]));

/** Only the ones in storage. */
export const published = (excursions: Excursions): Excursions => Object.fromEntries(Object.entries(excursions).filter(([, e]) => !e.unsent));

export function toExcursionRows(excursions: Excursions, userId: string, now: string): Row[] {
  return Object.entries(sent(excursions)).map(([slug, { bestMonths, regions, location, ...columns }]) => ({
    partitionKey: slug.split('--')[0],
    rowKey: slug,
    ...columns,
    ...(bestMonths && { bestMonths: bestMonths.join(',') }),
    ...(regions && { regions: JSON.stringify(regions) }),
    ...location,
    createdBy: userId,
    createdAt: now,
  }));
}

const columns = ['name', 'type', 'style', 'route', 'miles', 'gainFt', 'estHours', 'days', 'permit', 'bestMonths', 'alltrails', 'guide', 'area'];

export function fromExcursionRows(rows: Row[]): Excursions {
  return ExcursionsSchema.parse(
    Object.fromEntries(
      rows.map((r) => [
        r.rowKey,
        {
          ...Object.fromEntries(columns.filter((c) => c in r).map((c) => [c, c === 'bestMonths' ? String(r[c]).split(',').map(Number) : r[c]])),
          ...('regions' in r && { regions: JSON.parse(r.regions as string) }),
          ...('lat' in r && { location: { lat: r.lat, lng: r.lng } }),
        },
      ]),
    ),
  );
}

/** What's in storage, plus ones written by hand that aren't there yet. */
export const mergeExcursions = (inFile: Excursions, stored: Excursions): Excursions => ({
  ...Object.fromEntries(Object.entries(inFile).filter(([, e]) => e.unsent)),
  ...stored,
});
