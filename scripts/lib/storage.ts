/**
 * Converts between content/owner.json and the rows in Azure Table Storage.
 * Pure functions, so they can be tested without Azure. The tables are described in docs/PLAN.md.
 */
import { isDeepStrictEqual } from 'node:util';
import { photoId } from '../photos';
import { countryOf, photoRef, type OwnerProfile } from './schema';

export const tableNames = ['Users', 'UserSettings', 'Handles', 'Identities', 'Visits', 'Outings', 'Photos'] as const;
export type TableName = (typeof tableNames)[number];

export type Row = { partitionKey: string; rowKey: string } & Record<string, string | number | boolean>;
export type Rows = Record<TableName, Row[]>;

export interface PhotoFile {
  width: number;
  height: number;
  /** Such as "20210615-1153_IMG_2222.jpeg". */
  originalName: string;
}

/** Gaps between positions, so an item can move between two others by changing one row. */
export const STEP = 1000;

const placeOf = (excursionId: string) => excursionId.split('--')[0];

/** "20210615-1153_IMG_2222.jpeg" -> "2021-06-15T11:53", in local time where it was taken. */
export function takenAt(originalName: string): string | undefined {
  const m = /^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)_/.exec(originalName);
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}` : undefined;
}

/** Drops undefined values, which Table Storage can't hold. */
const row = (partitionKey: string, rowKey: string, columns: Record<string, string | number | boolean | undefined>): Row =>
  Object.fromEntries(
    Object.entries({ partitionKey, rowKey, ...columns }).filter(([, v]) => v !== undefined),
  ) as Row;

const outingKey = (excursionId: unknown, year: unknown, date: unknown) => `${excursionId}|${year}|${date ?? ''}`;
/** Leaves out the capture time in the name, so correcting it keeps the photo's id. */
const photoKey = (placeId: unknown, name: unknown) => `${placeId}|${photoId(String(name))}`;

/**
 * @param file looks up a photo by its place and its id in owner.json
 * @param owner after addOutingIds, or outings already in storage are added again
 * @param existing rows already in storage, whose random ids are kept
 */
export function toRows(
  owner: OwnerProfile,
  file: (place: string, photo: string) => PhotoFile,
  existing: Pick<Rows, 'Handles' | 'Photos'>,
  newId: () => string,
): Rows {
  const userId = (existing.Handles.find((h) => h.partitionKey === owner.handle)?.userId as string | undefined) ?? newId();
  const photoIds = new Map(existing.Photos.map((p) => [photoKey(p.placeId, p.originalName), p.rowKey]));

  const idOf = new Map<string, string>();
  for (const v of owner.visits) {
    for (const id of v.photos) {
      idOf.set(`${v.place}/${id}`, photoIds.get(photoKey(v.place, file(v.place, id).originalName)) ?? newId());
    }
  }

  const outingOf = new Map<string, string>();
  const outings = owner.outings.map((o) => {
    const id = o.id ?? newId();
    const keys = o.photos.map((p) => photoRef(o.excursion, p));
    for (const k of keys) outingOf.set(k, id);
    return row(userId, id, {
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
      coverPhotoId: idOf.get(keys[0]),
    });
  });

  return {
    Users: [row(userId, 'profile', { handle: owner.handle, displayName: owner.displayName, role: 'owner' })],
    UserSettings: [row(userId, 'settings', { isPrivate: false })],
    Handles: [row(owner.handle, 'handle', { userId })],
    Identities: [],
    Visits: owner.visits.map((v) =>
      row(userId, v.place, {
        years: JSON.stringify(v.years),
        rankPosition: v.rank * STEP,
        notes: v.notes,
        coverPhotoId: idOf.get(`${v.place}/${v.photos[0]}`),
      }),
    ),
    Outings: outings,
    Photos: owner.visits.flatMap((v) =>
      v.photos.map((id, i) => {
        const { width, height, originalName } = file(v.place, id);
        const key = `${v.place}/${id}`;
        return row(userId, idOf.get(key)!, {
          placeId: v.place,
          outingId: outingOf.get(key),
          position: (i + 1) * STEP,
          takenAt: takenAt(originalName),
          width,
          height,
          originalName,
        });
      }),
    ),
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
 * Rows changed on the site have an `editedAt`. In all others, `owner` may have something newer.
 *
 * @param owner after addOutingIds, or outings already in storage are added again
 * @param published the parks visited when the site was last backed up (content/profile.json). One of these that
 *   isn't in storage was removed on the site. Any other was written by hand and isn't there yet.
 */
export function pullEdits(owner: OwnerProfile, rows: Pick<Rows, 'Visits' | 'Outings'>, published: ReadonlySet<string>): string[] {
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
    const now = { ...outingFrom(r), photos: o.photos };
    if (!r.editedAt || isDeepStrictEqual(o, now)) return [o];
    changed.push(label(now));
    return [now];
  });
  for (const r of stored.values()) {
    const added = { ...outingFrom(r), photos: [] };
    owner.outings.push(added);
    changed.push(`${label(added)} (new)`);
  }
  owner.outings.sort((a, b) => a.excursion.localeCompare(b.excursion) || a.year - b.year);

  const inStorage = new Map(rows.Visits.map((r) => [r.rowKey, r]));
  const visits = owner.visits.length;
  owner.visits = owner.visits.filter((v) => {
    if (inStorage.has(v.place) || !published.has(v.place)) return true;
    changed.push(`${v.place} (deleted)`);
    return false;
  });
  let reranked = owner.visits.length !== visits;
  for (const r of rows.Visits) {
    // Outings written by hand have added their year to the visit, which storage doesn't know yet.
    const unsent = owner.outings.filter((o) => !o.id && placeOf(o.excursion) === r.rowKey).map((o) => o.year);
    const years = [...new Set([...(JSON.parse(r.years as string) as number[]), ...unsent])].sort((a, b) => a - b);
    const visit = owner.visits.find((v) => v.place === r.rowKey);
    if (!visit) {
      owner.visits.push({ place: r.rowKey, rank: (r.rankPosition as number) / STEP, years, ...optional(r, 'notes'), photos: [] });
      changed.push(`${r.rowKey} (new)`);
      reranked = true;
    } else if (r.editedAt && !isDeepStrictEqual([visit.years, visit.notes], [years, r.notes])) {
      visit.years = years;
      if (r.notes === undefined) delete visit.notes;
      else visit.notes = r.notes as string;
      changed.push(r.rowKey);
    }
  }
  if (reranked) closeRanks(owner);
  return changed;
}

/** Numbers each country's parks 1, 2, 3 again, keeping their order and ties. */
function closeRanks(owner: OwnerProfile): void {
  const ranks = new Map<string, number[]>();
  for (const v of owner.visits) ranks.set(countryOf(v.place), [...(ranks.get(countryOf(v.place)) ?? []), v.rank]);
  for (const [country, all] of ranks) ranks.set(country, [...new Set(all)].sort((a, b) => a - b));
  for (const v of owner.visits) v.rank = ranks.get(countryOf(v.place))!.indexOf(v.rank) + 1;
}

type Outing = OwnerProfile['outings'][number];

const optional = (r: Row, ...columns: string[]) => Object.fromEntries(columns.filter((c) => c in r).map((c) => [c, r[c]]));

/** A row as owner.json has it, without its photos. */
const outingFrom = (r: Row): Omit<Outing, 'photos'> => ({
  id: r.rowKey,
  excursion: r.excursionId as string,
  year: r.year as number,
  ...(r.isPartial === true && { partial: true }),
  ...optional(r, 'date', 'miles', 'gainFt', 'rating', 'notes'),
  ...('companyName' in r && { company: { name: r.companyName as string, ...('companyUrl' in r && { url: r.companyUrl as string }) } }),
});

/** Puts the rows back into the shape of owner.json, to check that nothing was lost. */
export function fromRows(rows: Rows, photoName: (originalName: string) => string): OwnerProfile {
  const user = rows.Users[0];
  const coverFirst = (photos: Row[], cover: unknown, place: string) =>
    [...photos]
      .sort((a, b) => Number(b.rowKey === cover) - Number(a.rowKey === cover))
      .map((p) => (p.placeId === place ? '' : `${p.placeId}/`) + photoName(p.originalName as string));
  const byPosition = rows.Photos.toSorted((a, b) => (a.position as number) - (b.position as number));
  const byTime = byPosition.toSorted((a, b) => String(a.takenAt ?? '').localeCompare(String(b.takenAt ?? '')));

  // A rank is a park's place in line within its country. Parks at the same position are tied.
  const line = rows.Visits.toSorted((a, b) => (a.rankPosition as number) - (b.rankPosition as number));
  const rankOf = (v: Row) => {
    const ahead = line.filter((x) => countryOf(x.rowKey) === countryOf(v.rowKey) && (x.rankPosition as number) < (v.rankPosition as number));
    return new Set(ahead.map((x) => x.rankPosition)).size + 1;
  };

  return {
    handle: user.handle as string,
    displayName: user.displayName as string,
    visits: line.map((v) => ({
      place: v.rowKey,
      rank: rankOf(v),
      years: JSON.parse(v.years as string),
      ...optional(v, 'notes'),
      photos: coverFirst(byPosition.filter((p) => p.placeId === v.rowKey), v.coverPhotoId, v.rowKey),
    })),
    outings: rows.Outings.map((o) => ({
      ...outingFrom(o),
      photos: coverFirst(byTime.filter((p) => p.outingId === o.rowKey), o.coverPhotoId, placeOf(o.excursionId as string)),
    })),
  };
}
