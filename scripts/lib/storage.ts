/**
 * Converts between content/owner.json and the rows in Azure Table Storage.
 * Pure functions, so they can be tested without Azure. The tables are described in docs/PLAN.md.
 */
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
 * @param existing rows already in storage, whose random ids are kept
 */
export function toRows(
  owner: OwnerProfile,
  file: (place: string, photo: string) => PhotoFile,
  existing: Pick<Rows, 'Handles' | 'Outings' | 'Photos'>,
  newId: () => string,
): Rows {
  const userId = (existing.Handles.find((h) => h.partitionKey === owner.handle)?.userId as string | undefined) ?? newId();
  const outingIds = new Map(existing.Outings.map((o) => [outingKey(o.excursionId, o.year, o.date), o.rowKey]));
  const photoIds = new Map(existing.Photos.map((p) => [photoKey(p.placeId, p.originalName), p.rowKey]));

  const idOf = new Map<string, string>();
  for (const v of owner.visits) {
    for (const id of v.photos) {
      idOf.set(`${v.place}/${id}`, photoIds.get(photoKey(v.place, file(v.place, id).originalName)) ?? newId());
    }
  }

  const outingOf = new Map<string, string>();
  const outings = owner.outings.map((o) => {
    const id = outingIds.get(outingKey(o.excursion, o.year, o.date)) ?? newId();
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

/** What the app can edit. Rows it has changed have an `editedAt`. */
const EDITABLE = ['notes', 'rating'] as const;

/**
 * Keeps `editedAt` on rows about to be written over, and names those whose edits
 * aren't in owner.json yet, because writing them would undo the edits.
 */
export function keepEdits(rows: Rows, existing: Rows): string[] {
  const lost: string[] = [];
  for (const table of ['Visits', 'Outings'] as const) {
    const edited = new Map(existing[table].filter((r) => r.editedAt).map((r) => [`${r.partitionKey}|${r.rowKey}`, r]));
    for (const r of rows[table]) {
      const old = edited.get(`${r.partitionKey}|${r.rowKey}`);
      if (!old) continue;
      r.editedAt = old.editedAt;
      if (EDITABLE.some((c) => old[c] !== r[c])) lost.push(table === 'Visits' ? r.rowKey : `${r.excursionId} ${r.date ?? r.year}`);
    }
  }
  return lost;
}

/** Copies edits made in the app into `owner`, and returns what changed. */
export function pullEdits(owner: OwnerProfile, rows: Pick<Rows, 'Visits' | 'Outings'>): string[] {
  const changed: string[] = [];
  const pull = (target: { notes?: string; rating?: number } | undefined, r: Row, label: string) => {
    if (!target) throw new Error(`${label} was edited in the app but isn't in owner.json`);
    if (EDITABLE.every((c) => target[c] === r[c])) return;
    delete target.notes;
    delete target.rating;
    Object.assign(target, Object.fromEntries(EDITABLE.filter((c) => c in r).map((c) => [c, r[c]])));
    changed.push(label);
  };
  for (const r of rows.Visits.filter((v) => v.editedAt)) pull(owner.visits.find((v) => v.place === r.rowKey), r, r.rowKey);
  const outings = new Map(owner.outings.map((o) => [outingKey(o.excursion, o.year, o.date), o]));
  for (const r of rows.Outings.filter((o) => o.editedAt)) {
    pull(outings.get(outingKey(r.excursionId, r.year, r.date)), r, `${r.excursionId} ${r.date ?? r.year}`);
  }
  return changed;
}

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

  const optional = (r: Row, ...columns: string[]) => Object.fromEntries(columns.filter((c) => c in r).map((c) => [c, r[c]]));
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
      excursion: o.excursionId as string,
      year: o.year as number,
      ...(o.isPartial === true && { partial: true }),
      ...optional(o, 'date', 'miles', 'gainFt', 'rating', 'notes'),
      ...('companyName' in o && { company: { name: o.companyName as string, ...('companyUrl' in o && { url: o.companyUrl as string }) } }),
      photos: coverFirst(byTime.filter((p) => p.outingId === o.rowKey), o.coverPhotoId, placeOf(o.excursionId as string)),
    })),
  };
}
