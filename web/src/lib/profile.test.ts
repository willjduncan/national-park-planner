import { describe, expect, it } from 'vitest';
import { excursionPath, hikesFor, otherExcursionsFor, placesFor, type CatalogPlace, type Excursion, type Profile, type ProfilePhoto } from './profile';

const place = (slug: string): CatalogPlace => ({ slug, name: slug, type: 'national-park', country: 'US', regions: ['Utah'], details: null });
const trail: Excursion = { slug: 'zion--x', name: 'X', place: 'zion', type: 'hike', style: 'day-hike', miles: 30, gainFt: 3000 };
const tour: Excursion = { slug: 'zion--tour', name: 'Tour', place: 'zion', type: 'tour' };
const profile = (over: Partial<Profile>): Profile => ({ handle: 'a', displayName: 'A', photoBaseUrl: '', visits: [], outings: [], photos: [], ...over });

const photo = (id: string, over: Partial<ProfilePhoto> = {}): ProfilePhoto => ({ id, place: 'zion', width: 1600, height: 1200, ...over });
const ids = (x: { photos: ProfilePhoto[] }) => x.photos.map((p) => p.id);

describe('placesFor', () => {
  it('adds a person’s history to shared places, cover photo first', () => {
    const p = profile({
      visits: [{ place: 'zion', rank: 1, years: [2021], notes: 'Go', coverPhotoId: 'b' }],
      photos: [photo('a'), photo('b'), photo('c'), { ...photo('d'), place: 'arches' }],
    });
    const [zion, olympic] = placesFor([place('zion'), place('olympic')], p);
    expect(zion).toMatchObject({ visited: true, rank: 1, yearsVisited: [2021], notes: 'Go' });
    expect(ids(zion)).toEqual(['b', 'a', 'c']);
    expect(olympic).toMatchObject({ visited: false, rank: undefined, yearsVisited: [], notes: '', photos: [] });
  });
});

describe('hikesFor', () => {
  const log = { id: 'o1', excursion: 'zion--x', year: 2021, partial: false };

  it('uses the listed route by default', () => {
    expect(hikesFor([trail], profile({ outings: [log] }))[0]).toMatchObject({ miles: 30, gainFt: 3000, partial: false, effortBand: 'Brutal' });
  });

  it('uses the person’s own numbers when given', () => {
    const [h] = hikesFor([trail], profile({ outings: [{ ...log, miles: 5, gainFt: 100 }] }));
    expect(h).toMatchObject({ miles: 5, gainFt: 100, effort: 32, effortBand: 'Easy' });
  });

  it('leaves gain unknown rather than borrowing the full trail’s', () => {
    const [h] = hikesFor([trail], profile({ outings: [{ ...log, miles: 3, partial: true }] }));
    expect(h).toMatchObject({ miles: 3, partial: true, effort: null, effortBand: null });
    expect(h.gainFt).toBeUndefined();
  });

  it('shows repeat outings as one hike, and counts the miles of each', () => {
    const outings = [
      { ...log, notes: 'First' },
      { ...log, id: 'o2', year: 2026, miles: 28, gainFt: 2900, coverPhotoId: 'new' },
      { ...log, id: 'o3', year: 2027, partial: true, miles: 2 },
    ];
    const photos = [photo('untimed', { outing: 'o2' }), photo('late', { outing: 'o2', takenAt: '2026-05-01T12:00' }), photo('new', { outing: 'o2', takenAt: '2026-05-01T13:00' }), photo('early', { outing: 'o2', takenAt: '2026-05-01T09:00' }), photo('old', { outing: 'o1' }), photo('park')];
    const hikes = hikesFor([trail], profile({ outings, photos }));
    expect(hikes).toHaveLength(1);
    expect(hikes[0]).toMatchObject({ completed: [2021, 2026, 2027], miles: 28, totalMiles: 58, partial: false, notes: 'First' });
    expect(ids(hikes[0])).toEqual(['new', 'early', 'late', 'untimed', 'old']);
  });

  it('keeps tours out of the hikes', () => {
    const p = profile({ outings: [log, { ...log, id: 'o2', excursion: 'zion--tour' }] });
    expect(hikesFor([trail, tour], p).map((h) => h.slug)).toEqual(['zion--x']);
    expect(otherExcursionsFor([trail, tour], p).map((e) => e.slug)).toEqual(['zion--tour']);
  });

  it('shows what the person did on a tour, and with whom', () => {
    const company = { name: 'River Co', url: 'https://example.com' };
    const trip = { ...log, excursion: 'zion--tour', miles: 54.7 };
    const [e] = otherExcursionsFor([tour], profile({ outings: [{ ...trip, company }, { ...trip, id: 'o2', year: 2026, company }] }));
    expect(e).toMatchObject({ miles: 54.7, partial: false, completed: [2021, 2026], companies: [company] });
  });

  it('gives hikes and other excursions their own addresses', () => {
    expect([trail, tour].map(excursionPath)).toEqual(['/hikes/zion--x', '/excursions/zion--tour']);
  });

  it('lists only trails the person has logged', () => {
    expect(hikesFor([trail], profile({}))).toEqual([]);
  });
});
