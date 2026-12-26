import { describe, expect, it } from 'vitest';
import { hikesFor, otherExcursionsFor, placesFor, type CatalogPlace, type Excursion, type Profile } from './profile';

const place = (slug: string): CatalogPlace => ({ slug, name: slug, type: 'national-park', country: 'US', regions: ['Utah'], details: null });
const trail: Excursion = { slug: 'zion--x', name: 'X', place: 'zion', type: 'hike', style: 'day-hike', miles: 30, gainFt: 3000 };
const tour: Excursion = { slug: 'zion--tour', name: 'Tour', place: 'zion', type: 'tour' };
const profile = (over: Partial<Profile>): Profile => ({ handle: 'a', displayName: 'A', visits: [], outings: [], ...over });

describe('placesFor', () => {
  it('adds a person’s history to shared places', () => {
    const p = profile({ visits: [{ place: 'zion', rank: 1, years: [2021], notes: 'Go', photos: ['img-1'] }] });
    const [zion, olympic] = placesFor([place('zion'), place('olympic')], p);
    expect(zion).toMatchObject({ visited: true, rank: 1, yearsVisited: [2021], notes: 'Go', photos: ['img-1'] });
    expect(olympic).toMatchObject({ visited: false, rank: undefined, yearsVisited: [], notes: '', photos: [] });
  });
});

describe('hikesFor', () => {
  const log = { excursion: 'zion--x', year: 2021, photos: [] };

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
      { ...log, photos: ['old'], notes: 'First' },
      { ...log, year: 2026, miles: 28, gainFt: 2900, photos: ['new'] },
      { ...log, year: 2027, partial: true, miles: 2 },
    ];
    const hikes = hikesFor([trail], profile({ outings }));
    expect(hikes).toHaveLength(1);
    expect(hikes[0]).toMatchObject({ completed: [2021, 2026, 2027], miles: 28, totalMiles: 58, partial: false, photos: ['new', 'old'], notes: 'First' });
  });

  it('keeps tours out of the hikes', () => {
    const p = profile({ outings: [log, { ...log, excursion: 'zion--tour' }] });
    expect(hikesFor([trail, tour], p).map((h) => h.slug)).toEqual(['zion--x']);
    expect(otherExcursionsFor([trail, tour], p).map((e) => e.slug)).toEqual(['zion--tour']);
  });

  it('lists only trails the person has logged', () => {
    expect(hikesFor([trail], profile({}))).toEqual([]);
  });
});
