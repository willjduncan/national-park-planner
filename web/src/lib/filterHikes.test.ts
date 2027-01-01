import { describe, expect, it } from 'vitest';
import type { Hike } from '../data/content';
import {
  defaultHikeFilters,
  filterHikes,
  hikeFiltersFromParams,
  hikeFiltersToParams,
} from './filterHikes';

const hike = (slug: string, over: Partial<Hike>): Hike => ({
  slug,
  name: slug,
  place: 'zion',
  type: 'hike',
  style: 'day-hike',
  miles: 1,
  totalMiles: 1,
  partial: false,
  outings: [], completed: [],
  companies: [],
  photos: [],
  effort: null,
  effortBand: null,
  notes: '',
  ...over,
});

const hikes = [
  hike('angels', { name: 'Angels Landing', miles: 5.4, gainFt: 1488, effort: 127, effortBand: 'Hard', bestMonths: [3, 4, 5, 9, 10, 11] }),
  hike('parus', { name: "Pa'rus Trail", miles: 3.4, gainFt: 100, effort: 26, effortBand: 'Easy' }),
  hike('sky', { name: 'Sky Pond', place: 'rocky-mountain', route: 'out-and-back', miles: 9.4, gainFt: 1750, effort: 181, effortBand: 'Very hard', bestMonths: [6, 7, 8] }),
];

describe('filterHikes', () => {
  it('sorts by effort, hardest first, by default', () => {
    expect(filterHikes(hikes, defaultHikeFilters).map((h) => h.slug)).toEqual(['sky', 'angels', 'parus']);
  });

  it('searches hike and park names', () => {
    const names = { 'rocky-mountain': 'Rocky Mountain', zion: 'Zion' } as Record<string, string>;
    const f = { ...defaultHikeFilters, query: 'rocky' };
    expect(filterHikes(hikes, f, (h) => names[h.place]).map((h) => h.slug)).toEqual(['sky']);
  });

  it('keeps hikes with no months when filtering by month', () => {
    const f = { ...defaultHikeFilters, month: '7' };
    expect(filterHikes(hikes, f).map((h) => h.slug)).toEqual(['sky', 'parus']);
    expect(hikeFiltersFromParams(hikeFiltersToParams(f))).toEqual(f);
  });

  it('filters by effort band and park', () => {
    expect(filterHikes(hikes, { ...defaultHikeFilters, effort: 'Hard' }).map((h) => h.slug)).toEqual(['angels']);
    expect(filterHikes(hikes, { ...defaultHikeFilters, place: 'zion' })).toHaveLength(2);
  });

  it('filters by route type, leaving out hikes without one', () => {
    const f = { ...defaultHikeFilters, route: 'out-and-back' as const };
    expect(filterHikes(hikes, f).map((h) => h.slug)).toEqual(['sky']);
    expect(hikeFiltersFromParams(hikeFiltersToParams(f))).toEqual(f);
  });
});

describe('hike filter URL params', () => {
  it('round-trips and omits defaults', () => {
    const f = { ...defaultHikeFilters, place: 'zion', sort: 'miles' as const, view: 'table' as const };
    const params = hikeFiltersToParams(f);
    expect(params.toString()).toBe('park=zion&sort=miles&view=table');
    expect(hikeFiltersFromParams(params)).toEqual(f);
  });

  it('ignores an unknown sort, view or month', () => {
    expect(hikeFiltersFromParams(new URLSearchParams('sort=bogus&view=bogus&month=13'))).toEqual(defaultHikeFilters);
  });
});
