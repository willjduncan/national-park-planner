import { describe, expect, it } from 'vitest';
import { photoId } from '../photos';
import type { OwnerProfile } from './schema';
import { fromRows, keepEdits, pullEdits, takenAt, toRows, type Rows } from './storage';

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
    { excursion: 'zion--narrows', year: 2021, date: '2021-06-20', partial: true, miles: 3, gainFt: 0, photos: ['img-3', 'img-1'] },
    { excursion: 'zion--narrows', year: 2026, company: { name: 'River Co', url: 'https://example.com' }, photos: ['nz-fiordland/img-7'] },
  ],
};
const file = (_place: string, id: string) => ({ width: 1600, height: 1200, originalName: `20210620-090${id.at(-1)}_${id.toUpperCase().replace('-', '_')}.jpeg` });
const none = { Handles: [], Outings: [], Photos: [] };
const counter = () => {
  let n = 0;
  return () => `id${++n}`;
};
const convert = (existing: Pick<Rows, 'Handles' | 'Outings' | 'Photos'> = none, newId = counter()) => toRows(owner, file, existing, newId);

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

describe('edits made in the app', () => {
  const edited = () => {
    const rows = convert();
    Object.assign(rows.Visits[0], { notes: 'Edited', editedAt: '2026-12-28T09:00:00Z' });
    Object.assign(rows.Outings[0], { rating: 5, editedAt: '2026-12-28T09:01:00Z' });
    delete rows.Outings[0].notes;
    return rows;
  };

  it('are not written over by an older owner.json', () => {
    expect(keepEdits(convert(edited()), edited())).toEqual(['zion', 'zion--narrows 2021-06-20']);
  });

  it('can be pulled into owner.json, and are then safe to import', () => {
    const mine = structuredClone(owner);
    expect(pullEdits(mine, edited())).toEqual(['zion', 'zion--narrows 2021-06-20']);
    expect(mine.visits[0]).toEqual({ ...owner.visits[0], notes: 'Edited' });
    expect(mine.outings).toEqual([{ ...owner.outings[0], rating: 5 }, owner.outings[1]]);
    expect(pullEdits(mine, edited())).toEqual([]);

    const rows = toRows(mine, file, edited(), counter());
    expect(keepEdits(rows, edited())).toEqual([]);
    expect(rows).toEqual(edited());
  });

  it('can be a cleared note', () => {
    const rows = edited();
    delete rows.Visits[0].notes;
    const mine = structuredClone(owner);
    pullEdits(mine, rows);
    expect(mine.visits[0]).not.toHaveProperty('notes');
  });

  it('do not stop changes to rows the app never touched', () => {
    const mine = { ...owner, visits: owner.visits.map((v) => ({ ...v, notes: 'From the file' })) };
    expect(keepEdits(toRows(mine, file, convert(), counter()), convert())).toEqual([]);
  });
});

it('reads the capture time from a file name', () => {
  expect(takenAt('20210615-1153_IMG_2222.jpeg')).toBe('2021-06-15T11:53');
  expect(takenAt('IMG_6755.jpeg')).toBeUndefined();
});
