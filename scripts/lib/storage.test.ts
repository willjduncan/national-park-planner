import { describe, expect, it } from 'vitest';
import { photoId } from '../photos';
import type { OwnerProfile } from './schema';
import { addOutingIds, fromRows, keepEditedAt, pullEdits, takenAt, toRows, type Row, type Rows } from './storage';

const owner: OwnerProfile = {
  handle: 'owner',
  displayName: 'Owner',
  visits: [
    { place: 'zion', rank: 1, years: [2009, 2021], notes: 'Go', photos: ['img-2', 'img-1', 'img-3'] },
    { place: 'nz-fiordland', rank: 1, years: [2025], photos: ['img-7'] },
    { place: 'arches', rank: 2, years: [], photos: [] },
    { place: 'kings-canyon', rank: 2, years: [2021], photos: [] },
    { place: 'yosemite', rank: 3, years: [2021], photos: [] },
  ],
  outings: [
    { id: '11111111-1111-4111-8111-111111111111', excursion: 'zion--narrows', year: 2021, date: '2021-06-20', partial: true, miles: 3, gainFt: 0, photos: ['img-3', 'img-1'] },
    { id: '22222222-2222-4222-8222-222222222222', excursion: 'zion--narrows', year: 2026, company: { name: 'River Co', url: 'https://example.com' }, photos: ['nz-fiordland/img-7'] },
  ],
};
const file = (_place: string, id: string) => ({ width: 1600, height: 1200, originalName: `20210620-090${id.at(-1)}_${id.toUpperCase().replace('-', '_')}.jpeg` });
const none = { Handles: [], Photos: [] };
const counter = () => {
  let n = 0;
  return () => `id${++n}`;
};
const convert = (existing: Pick<Rows, 'Handles' | 'Photos'> = none, newId = counter()) => toRows(owner, file, existing, newId);

describe('storage rows', () => {
  it('loses nothing on the way there and back', () => {
    const back = fromRows(convert(), photoId);
    expect(back.outings).toEqual(owner.outings);
    expect(back.visits.toSorted((a, b) => a.place.localeCompare(b.place))).toEqual(owner.visits.toSorted((a, b) => a.place.localeCompare(b.place)));
  });

  it('keeps the same ids when run again', () => {
    const first = convert();
    const again = convert(first, () => {
      throw new Error('made a new id');
    });
    expect(again).toEqual(first);
  });

  it('keeps a photo’s id when its capture time is corrected', () => {
    const first = convert();
    const untimed = { ...first, Photos: first.Photos.map((p) => ({ ...p, originalName: String(p.originalName).replace(/^[\d-]+_/, '') })) };
    expect(convert(untimed).Photos).toEqual(first.Photos);
  });

  it('ties a photo to its place and its outing, and only one outing', () => {
    const { Photos, Outings } = convert();
    const byName = (n: string) => Photos.find((p) => photoId(p.originalName as string) === n)!;
    expect(byName('img-1')).toMatchObject({ placeId: 'zion', outingId: Outings[0].rowKey, takenAt: '2021-06-20T09:01' });
    expect(byName('img-2').outingId).toBeUndefined();
    expect(Outings[0].coverPhotoId).toBe(byName('img-3').rowKey);
  });
});

describe('changes made on the site', () => {
  const at = '2026-12-28T09:00:00Z';
  const published = new Set(owner.visits.map((v) => v.place));
  /** What is in storage once `change` was made on the site. */
  const after = (change: (rows: Rows) => void) => {
    const rows = convert();
    change(rows);
    return rows;
  };
  const pull = (rows: Rows, mine = structuredClone(owner)) => ({ changed: pullEdits(mine, rows, published), mine });
  const newOuting = (year = 2026): Row => ({ partitionKey: 'id1', rowKey: '33333333-3333-4333-8333-333333333333', excursionId: 'arches--delicate-arch', year, isPartial: false, rating: 5, editedAt: at });

  it('are copied into owner.json once, and are then safe to import', () => {
    const rows = after((r) => {
      Object.assign(r.Visits[0], { notes: 'Edited', years: '[2009,2021,2026]', editedAt: at });
      Object.assign(r.Outings[0], { year: 2020, date: '2020-06-20', rating: 5, editedAt: at });
      delete r.Outings[0].miles;
      delete r.Outings[0].gainFt;
    });
    const { changed, mine } = pull(rows);
    expect(changed).toEqual(['zion--narrows 2020-06-20', 'zion']);
    expect(mine.visits[0]).toEqual({ ...owner.visits[0], notes: 'Edited', years: [2009, 2021, 2026] });
    const { miles: _, gainFt: __, ...kept } = owner.outings[0];
    expect(mine.outings[0]).toEqual({ ...kept, year: 2020, date: '2020-06-20', rating: 5 });
    expect(pull(rows, mine).changed).toEqual([]);

    const again = toRows(mine, file, rows, counter());
    keepEditedAt(again, rows);
    expect(again).toEqual(rows);
  });

  it('can be a cleared note', () => {
    const { mine } = pull(after((r) => {
      delete r.Visits[0].notes;
      r.Visits[0].editedAt = at;
    }));
    expect(mine.visits[0]).not.toHaveProperty('notes');
  });

  it('can be a new outing in a new park, ranked last', () => {
    const { changed, mine } = pull(after((r) => {
      r.Outings.push(newOuting());
      r.Visits.push({ partitionKey: 'id1', rowKey: 'olympic', rankPosition: 4000, years: '[2026]', editedAt: at });
    }));
    expect(changed).toEqual(['arches--delicate-arch 2026 (new)', 'olympic (new)']);
    expect(mine.outings[0]).toEqual({ id: newOuting().rowKey, excursion: 'arches--delicate-arch', year: 2026, rating: 5, photos: [] });
    expect(mine.visits.at(-1)).toEqual({ place: 'olympic', rank: 4, years: [2026], photos: [] });
  });

  it('can be a deleted outing, whose photos stay with the park', () => {
    const { changed, mine } = pull(after((r) => void r.Outings.shift()));
    expect(changed).toEqual(['zion--narrows 2021-06-20 (deleted)']);
    expect(mine.outings).toEqual([owner.outings[1]]);
    expect(mine.visits).toEqual(owner.visits);
  });

  it('can be a deleted visit, which closes the gap in the ranking but keeps ties', () => {
    const { changed, mine } = pull(after((r) => void (r.Visits = r.Visits.filter((v) => v.rowKey !== 'zion'))));
    expect(changed).toEqual(['zion (deleted)']);
    expect(mine.visits.map((v) => [v.place, v.rank])).toEqual([['nz-fiordland', 1], ['arches', 1], ['kings-canyon', 1], ['yosemite', 2]]);
  });

  it('leave alone what was written by hand and is not in storage yet', () => {
    const mine = structuredClone(owner);
    mine.visits.push({ place: 'olympic', rank: 4, years: [2027], photos: [] });
    mine.visits[0].years.push(2027);
    mine.visits[2].notes = 'From the file';
    mine.outings.push({ excursion: 'zion--narrows', year: 2027, photos: [] });
    const before = structuredClone(mine);
    expect(pull(after((r) => (r.Visits[0].editedAt = at)), mine).changed).toEqual([]);
    expect(mine).toEqual(before);
  });
});

it('finds the ids of outings written without one, so they are not added again', () => {
  const { id: _, ...unnumbered } = owner.outings[0];
  const mine: OwnerProfile = { ...owner, outings: [unnumbered, { excursion: 'zion--narrows', year: 2030, photos: [] }] };
  expect(addOutingIds(mine, convert())).toBe(1);
  expect(mine.outings.map((o) => o.id)).toEqual([owner.outings[0].id, undefined]);
});

it('reads the capture time from a file name', () => {
  expect(takenAt('20210615-1153_IMG_2222.jpeg')).toBe('2021-06-15T11:53');
  expect(takenAt('IMG_6755.jpeg')).toBeUndefined();
});
