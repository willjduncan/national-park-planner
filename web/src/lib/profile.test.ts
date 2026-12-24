import { describe, expect, it } from 'vitest';
import { hikesFor, placesFor, type CatalogPlace, type Profile, type Trail } from './profile';

const place = (slug: string): CatalogPlace => ({ slug, name: slug, type: 'national-park', country: 'US', regions: ['Utah'], details: null });
const trail: Trail = { slug: 'zion--x', name: 'X', place: 'zion', type: 'day-hike', miles: 30, gainFt: 3000 };
const profile = (over: Partial<Profile>): Profile => ({ handle: 'a', displayName: 'A', visits: [], hikes: [], ...over });

describe('placesFor', () => {
  it('adds a person’s history to shared places', () => {
    const p = profile({ visits: [{ place: 'zion', rank: 1, years: [2021], notes: 'Go', photos: ['img-1'] }] });
    const [zion, olympic] = placesFor([place('zion'), place('olympic')], p);
    expect(zion).toMatchObject({ visited: true, rank: 1, yearsVisited: [2021], notes: 'Go', photos: ['img-1'] });
    expect(olympic).toMatchObject({ visited: false, rank: undefined, yearsVisited: [], notes: '', photos: [] });
  });
});

describe('hikesFor', () => {
  const log = { trail: 'zion--x', years: [2021], photos: [] };

  it('uses the listed route by default', () => {
    expect(hikesFor([trail], profile({ hikes: [log] }))[0]).toMatchObject({ miles: 30, gainFt: 3000, partial: false, effortBand: 'Brutal' });
  });

  it('uses the person’s own numbers when given', () => {
    const [h] = hikesFor([trail], profile({ hikes: [{ ...log, miles: 5, gainFt: 100 }] }));
    expect(h).toMatchObject({ miles: 5, gainFt: 100, effort: 32, effortBand: 'Easy' });
  });

  it('leaves gain unknown rather than borrowing the full trail’s', () => {
    const [h] = hikesFor([trail], profile({ hikes: [{ ...log, miles: 3, partial: true }] }));
    expect(h).toMatchObject({ miles: 3, partial: true, effort: null, effortBand: null });
    expect(h.gainFt).toBeUndefined();
  });

  it('lists only trails the person has logged', () => {
    expect(hikesFor([trail], profile({}))).toEqual([]);
  });
});
