/**
 * Converts between content/owner.json and the rows in Azure Table Storage.
 * Pure functions, so they can be tested without Azure. The tables are described in docs/PLAN.md.
 */
import { isDeepStrictEqual } from 'node:util';
import { countryOf, type OwnerProfile } from './schema';

export const tableNames = ['Users', 'UserSettings', 'Handles', 'Identities', 'Visits', 'Outings', 'Photos'] as const;
export type TableName = (typeof tableNames)[number];

export type Row = { partitionKey: string; rowKey: string } & Record<string, string | number | boolean>;
export type Rows = Record<TableName, Row[]>;

/** The gap between positions. The API uses the same one (api/src/Api/Services/TableProfileStore.cs). */
export const STEP = 1000;

const placeOf = (excursionId: string) => excursionId.split('--')[0];

/** Drops undefined values, which Table Storage can't hold. */
const row = (partitionKey: string, rowKey: string, columns: Record<string, string | number | boolean | undefined>): Row =>
  Object.fromEntries(
    Object.entries({ partitionKey, rowKey, ...columns }).filter(([, v]) => v !== undefined),
  ) as Row;

const outingKey = (excursionId: unknown, year: unknown, date: unknown) => `${excursionId}|${year}|${date ?? ''}`;

/**
 * @param owner after addOutingIds, or outings already in storage are added again
 * @param existing rows already in storage, which say who the owner is there
 */
export function toRows(owner: OwnerProfile, existing: Pick<Rows, 'Handles'>, newId: () => string): Rows {
  const userId = (existing.Handles.find((h) => h.partitionKey === owner.handle)?.userId as string | undefined) ?? newId();
  return {
    Users: [row(userId, 'profile', { handle: owner.handle, displayName: owner.displayName, role: 'owner' })],
    UserSettings: [row(userId, 'settings', { isPrivate: false })],
    Handles: [row(owner.handle, 'handle', { userId })],
    Identities: [],
    Visits: owner.visits.map((v) =>
      row(userId, v.place, { years: JSON.stringify(v.years), rankPosition: v.rank * STEP, notes: v.notes, coverPhotoId: v.cover }),
    ),
    Outings: owner.outings.map((o) =>
      row(userId, o.id ?? newId(), {
        excursionId: o.excursion,
        year: o.year,
        date: o.date,
        isPartial: o.partial ?? false,
        miles: o.miles,
        gainFt: o.gainFt,
        rating: o.rating,
        notes: o.notes,
        companyName: o.company?.name,
        companyUrl: o.company?.url,
        coverPhotoId: o.cover,
      }),
    ),
    Photos: owner.photos.map(({ id, place, outing, ...columns }) => row(userId, id, { placeId: place, outingId: outing, ...columns })),
  };
}

/** Gives outings that are in storage the id they have there. Those without one are new, written by hand. */
export function addOutingIds(owner: OwnerProfile, rows: Pick<Rows, 'Outings'>): number {
  const ids = new Map(rows.Outings.map((r) => [outingKey(r.excursionId, r.year, r.date), r.rowKey]));
  const missing = owner.outings.filter((o) => !o.id && ids.has(outingKey(o.excursion, o.year, o.date)));
  for (const o of missing) o.id = ids.get(outingKey(o.excursion, o.year, o.date));
  return missing.length;
}

/** Keeps `editedAt` on rows about to be written over. */
export function keepEditedAt(rows: Rows, existing: Rows): void {
  for (const table of ['Visits', 'Outings'] as const) {
    const edited = new Map(existing[table].filter((r) => r.editedAt).map((r) => [`${r.partitionKey}|${r.rowKey}`, r.editedAt]));
    for (const r of rows[table]) {
      const at = edited.get(`${r.partitionKey}|${r.rowKey}`);
      if (at) r.editedAt = at;
    }
  }
}

/**
 * Copies what was added, changed and deleted on the site into `owner`, and returns what that changed.
 * Visits and outings changed on the site have an `editedAt`. In all others, `owner` may have something newer.
 * Photos and the ranking are only ever changed on the site, so storage is always right about those.
 *
 * @param owner after addOutingIds, or outings already in storage are added again
 * @param published the parks visited when the site was last backed up (content/profile.json). One of these that
 *   isn't in storage was removed on the site. Any other was written by hand and isn't there yet.
 */
export function pullEdits(owner: OwnerProfile, rows: Pick<Rows, 'Visits' | 'Outings' | 'Photos'>, published: ReadonlySet<string>): string[] {
  const changed: string[] = [];
  const label = (o: Outing) => `${o.excursion} ${o.date ?? o.year}`;

  const stored = new Map(rows.Outings.map((r) => [r.rowKey, r]));
  owner.outings = owner.outings.flatMap((o) => {
    if (!o.id) return [o];
    const r = stored.get(o.id);
    stored.delete(o.id);
    if (!r) {
      changed.push(`${label(o)} (deleted)`);
      return [];
    }
    const now = outingFrom(r);
    if (!r.editedAt || isDeepStrictEqual(o, now)) return [o];
    changed.push(label(now));
    return [now];
  });
  for (const r of stored.values()) {
    const added = outingFrom(r);
    owner.outings.push(added);
    changed.push(`${label(added)} (new)`);
  }
  owner.outings.sort((a, b) => a.excursion.localeCompare(b.excursion) || a.year - b.year);

  const inStorage = new Map(rows.Visits.map((r) => [r.rowKey, r]));
  owner.visits = owner.visits.filter((v) => {
    if (inStorage.has(v.place) || !published.has(v.place)) return true;
    changed.push(`${v.place} (deleted)`);
    return false;
  });
  for (const r of rows.Visits) {
    // Outings written by hand have added their year to the visit, which storage doesn't know yet.
    const unsent = owner.outings.filter((o) => !o.id && placeOf(o.excursion) === r.rowKey).map((o) => o.year);
    const years = [...new Set([...(JSON.parse(r.years as string) as number[]), ...unsent])].sort((a, b) => a - b);
    const visit = owner.visits.find((v) => v.place === r.rowKey);
    if (!visit) {
      owner.visits.push({ place: r.rowKey, rank: (r.rankPosition as number) / STEP, years, ...optional(r, 'notes'), ...coverFrom(r) });
      changed.push(`${r.rowKey} (new)`);
    } else if (r.editedAt && !isDeepStrictEqual([visit.years, visit.notes, visit.cover], [years, r.notes, r.coverPhotoId])) {
      const { notes: _, cover: __, ...kept } = visit;
      owner.visits[owner.visits.indexOf(visit)] = { ...kept, years, ...optional(r, 'notes'), ...coverFrom(r) };
      changed.push(r.rowKey);
    }
  }
  closeRanks(owner);
  const ranks = owner.visits.map((v) => v.rank);
  for (const v of owner.visits) {
    const r = inStorage.get(v.place);
    if (r) v.rank = (r.rankPosition as number) / STEP;
  }
  closeRanks(owner);
  if (owner.visits.some((v, i) => v.rank !== ranks[i])) changed.push('the ranking');

  const before = new Map(owner.photos.map((p) => [p.id, p]));
  owner.photos = photosFrom(rows);
  for (const p of owner.photos) {
    const old = before.get(p.id);
    before.delete(p.id);
    if (!isDeepStrictEqual(old, p)) changed.push(`photo ${photoLabel(p)}${old ? '' : ' (new)'}`);
  }
  for (const p of before.values()) changed.push(`photo ${photoLabel(p)} (deleted)`);
  return changed;
}

const photoLabel = (p: Photo) => `${p.place} ${p.originalName ?? p.takenAt ?? p.id}`;

/** Numbers each country's parks 1, 2, 3 again, keeping their order and ties. */
function closeRanks(owner: OwnerProfile): void {
  const ranks = new Map<string, number[]>();
  for (const v of owner.visits) ranks.set(countryOf(v.place), [...(ranks.get(countryOf(v.place)) ?? []), v.rank]);
  for (const [country, all] of ranks) ranks.set(country, [...new Set(all)].sort((a, b) => a - b));
  for (const v of owner.visits) v.rank = ranks.get(countryOf(v.place))!.indexOf(v.rank) + 1;
}

type Outing = OwnerProfile['outings'][number];
type Photo = OwnerProfile['photos'][number];

const optional = (r: Row, ...columns: string[]) => Object.fromEntries(columns.filter((c) => c in r).map((c) => [c, r[c]]));

const coverFrom = (r: Row) => ('coverPhotoId' in r ? { cover: r.coverPhotoId as string } : {});

const outingFrom = (r: Row): Outing => ({
  id: r.rowKey,
  excursion: r.excursionId as string,
  year: r.year as number,
  ...(r.isPartial === true && { partial: true }),
  ...optional(r, 'date', 'miles', 'gainFt', 'rating', 'notes'),
  ...('companyName' in r && { company: { name: r.companyName as string, ...('companyUrl' in r && { url: r.companyUrl as string }) } }),
  ...coverFrom(r),
});

/** By park, oldest first, as the API sorts them. When an outing was deleted, its photos stay with the park. */
function photosFrom(rows: Pick<Rows, 'Outings' | 'Photos'>): Photo[] {
  const outings = new Set(rows.Outings.map((o) => o.rowKey));
  const order = (p: Photo) => [p.place, p.takenAt ?? '9999', p.originalName ?? '', p.id].join('|');
  return rows.Photos.map((r): Photo => ({
    id: r.rowKey,
    place: r.placeId as string,
    ...(outings.has(r.outingId as string) && { outing: r.outingId as string }),
    ...optional(r, 'takenAt', 'caption'),
    width: r.width as number,
    height: r.height as number,
    ...optional(r, 'originalName', 'createdAt'),
  })).sort((a, b) => (order(a) < order(b) ? -1 : 1));
}

/** Puts the rows back into the shape of owner.json, to check that nothing was lost. */
export function fromRows(rows: Rows): OwnerProfile {
  const user = rows.Users[0];
  // A rank is a park's place in line within its country. Parks at the same position are tied.
  const line = rows.Visits.toSorted((a, b) => (a.rankPosition as number) - (b.rankPosition as number));
  const rankOf = (v: Row) => {
    const ahead = line.filter((x) => countryOf(x.rowKey) === countryOf(v.rowKey) && (x.rankPosition as number) < (v.rankPosition as number));
    return new Set(ahead.map((x) => x.rankPosition)).size + 1;
  };

  return {
    handle: user.handle as string,
    displayName: user.displayName as string,
    visits: line.map((v) => ({ place: v.rowKey, rank: rankOf(v), years: JSON.parse(v.years as string), ...optional(v, 'notes'), ...coverFrom(v) })),
    outings: rows.Outings.map(outingFrom),
    photos: photosFrom(rows),
  };
}
