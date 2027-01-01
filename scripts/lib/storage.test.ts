import { describe, expect, it } from 'vitest';
import type { OwnerProfile } from './schema';
import { addOutingIds, fromRows, keepEditedAt, pullEdits, toRows, type Row, type Rows } from './storage';

const [narrows2021, narrows2026] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
const photo = (n: number, place: string, more: Partial<OwnerProfile['photos'][number]> = {}): OwnerProfile['photos'][number] => ({ id: `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${n}`, place, takenAt: `2021-06-20T09:0${n}`, width: 1600, height: 1200, originalName: `IMG_${n}.jpeg`, ...more });
const photos = [photo(7, 'nz-fiordland', { outing: narrows2026 }), photo(1, 'zion', { outing: narrows2021 }), photo(2, 'zion'), photo(3, 'zion', { outing: narrows2021 })];

const owner: OwnerProfile = {
  handle: 'owner',
  displayName: 'Owner',
  visits: [
    { place: 'zion', rank: 1, years: [2009, 2021], notes: 'Go', cover: photos[2].id },
    { place: 'nz-fiordland', rank: 1, years: [2025], cover: photos[0].id },
    { place: 'arches', rank: 2, years: [] },
    { place: 'kings-canyon', rank: 2, years: [2021] },
    { place: 'yosemite', rank: 3, years: [2021] },
  ],
  outings: [
    { id: narrows2021, excursion: 'zion--narrows', year: 2021, date: '2021-06-20', partial: true, miles: 3, gainFt: 0, cover: photos[3].id },
    { id: narrows2026, excursion: 'zion--narrows', year: 2026, company: { name: 'River Co', url: 'https://example.com' } },
  ],
  photos,
};
const none = { Handles: [] };
const counter = () => {
  let n = 0;
  return () => `id${++n}`;
};
const convert = (existing: Pick<Rows, 'Handles'> = none, newId = counter()) => toRows(owner, existing, newId);

describe('storage rows', () => {
  it('loses nothing on the way there and back', () => {
    const back = fromRows(convert());
    const byPlace = (o: OwnerProfile) => ({ ...o, visits: o.visits.toSorted((a, b) => a.place.localeCompare(b.place)) });
    expect(byPlace(back)).toEqual(byPlace(owner));
  });

  it('keeps the same ids when run again', () => {
    const first = convert();
    const again = convert(first, () => {
      throw new Error('made a new id');
    });
    expect(again).toEqual(first);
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

    const again = toRows(mine, rows, counter());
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
    expect(mine.outings[0]).toEqual({ id: newOuting().rowKey, excursion: 'arches--delicate-arch', year: 2026, rating: 5 });
    expect(mine.visits.at(-1)).toEqual({ place: 'olympic', rank: 4, years: [2026] });
  });

  it('can be a deleted outing, whose photos stay with the park', () => {
    const { changed, mine } = pull(after((r) => void r.Outings.shift()));
    expect(changed).toEqual(['zion--narrows 2021-06-20 (deleted)', 'photo zion IMG_1.jpeg', 'photo zion IMG_3.jpeg']);
    expect(mine.outings).toEqual([owner.outings[1]]);
    expect(mine.visits).toEqual(owner.visits);
    expect(mine.photos).toEqual(photos.map((p) => (p.outing === narrows2021 ? photo(Number(p.id.at(-1)), 'zion') : p)));
  });

  it('can be a new, moved or deleted photo, and a new cover', () => {
    const rows = after((r) => {
      const [fiordland, first, park] = r.Photos;
      delete first.outingId;
      Object.assign(r.Visits[0], { coverPhotoId: first.rowKey, editedAt: at });
      r.Photos = [fiordland, first, r.Photos[3], { ...park, rowKey: photo(4, 'zion').id, takenAt: '2020-01-01T10:00', originalName: 'IMG_4.jpeg', createdAt: at }];
    });
    const { changed, mine } = pull(rows);
    expect(changed).toEqual(['zion', 'photo zion IMG_4.jpeg (new)', 'photo zion IMG_1.jpeg', 'photo zion IMG_2.jpeg (deleted)']);
    expect(mine.visits[0].cover).toBe(photos[1].id);
    expect(mine.photos).toEqual([photos[0], photo(4, 'zion', { takenAt: '2020-01-01T10:00', createdAt: at }), photo(1, 'zion'), photos[3]]);
    expect(pull(rows, mine).changed).toEqual([]);
  });

  it('can be a deleted visit, which closes the gap in the ranking but keeps ties', () => {
    const { changed, mine } = pull(after((r) => void (r.Visits = r.Visits.filter((v) => v.rowKey !== 'zion'))));
    expect(changed).toEqual(['zion (deleted)']);
    expect(mine.visits.map((v) => [v.place, v.rank])).toEqual([['nz-fiordland', 1], ['arches', 1], ['kings-canyon', 1], ['yosemite', 2]]);
  });

  it('can be a new ranking, in one country', () => {
    const rows = after((r) => {
      const position: Record<string, number> = { yosemite: 1000, zion: 2000, arches: 2000, 'kings-canyon': 3000 };
      for (const v of r.Visits) v.rankPosition = position[v.rowKey] ?? v.rankPosition;
    });
    const { changed, mine } = pull(rows);
    expect(changed).toEqual(['the ranking']);
    expect(mine.visits.map((v) => [v.place, v.rank])).toEqual([['zion', 2], ['nz-fiordland', 1], ['arches', 2], ['kings-canyon', 3], ['yosemite', 1]]);
    expect(pull(rows, mine).changed).toEqual([]);
    expect(toRows(mine, rows, counter())).toEqual(rows);
  });

  it('leave alone what was written by hand and is not in storage yet', () => {
    const mine = structuredClone(owner);
    mine.visits.push({ place: 'olympic', rank: 4, years: [2027] });
    mine.visits[0].years.push(2027);
    mine.visits[2].notes = 'From the file';
    mine.outings.push({ excursion: 'zion--narrows', year: 2027 });
    const before = structuredClone(mine);
    expect(pull(after((r) => (r.Visits[0].editedAt = at)), mine).changed).toEqual([]);
    expect(mine).toEqual(before);
  });
});

it('finds the ids of outings written without one, so they are not added again', () => {
  const { id: _, ...unnumbered } = owner.outings[0];
  const mine: OwnerProfile = { ...owner, outings: [unnumbered, { excursion: 'zion--narrows', year: 2030 }] };
  expect(addOutingIds(mine, convert())).toBe(1);
  expect(mine.outings.map((o) => o.id)).toEqual([owner.outings[0].id, undefined]);
});
