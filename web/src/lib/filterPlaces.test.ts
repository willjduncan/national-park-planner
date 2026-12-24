import { describe, expect, it } from 'vitest';
import type { Place } from '../data/content';
import { defaultFilters, filterPlaces, filtersFromParams, filtersToParams } from './filterPlaces';

const place = (p: Partial<Place> & Pick<Place, 'name' | 'slug'>): Place => ({
  type: 'national-park',
  country: 'US',
  regions: ['Utah'],
  visited: false,
  yearsVisited: [],
  photos: [],
  notes: '',
  details: null,
  ...p,
});

const zion = place({ name: 'Zion', slug: 'zion', visited: true, rank: 4, established: 1919, acres: 147242 });
const arches = place({ name: 'Arches', slug: 'arches', visited: true, rank: 15, established: 1971, acres: 76679 });
const denali = place({ name: 'Denali', slug: 'denali', regions: ['Alaska'], established: 1917, acres: 4740911 });
const all = [denali, arches, zion];

const names = (ps: Place[]) => ps.map((p) => p.name);

describe('filterPlaces', () => {
  it('sorts by rank with unranked places last', () => {
    expect(names(filterPlaces(all, defaultFilters))).toEqual(['Zion', 'Arches', 'Denali']);
  });

  it('filters by visit status', () => {
    expect(names(filterPlaces(all, { ...defaultFilters, status: 'not-visited' }))).toEqual(['Denali']);
    expect(names(filterPlaces(all, { ...defaultFilters, status: 'visited' }))).toEqual(['Zion', 'Arches']);
  });

  it('matches the query against names and regions, ignoring case', () => {
    expect(names(filterPlaces(all, { ...defaultFilters, query: 'ALAS' }))).toEqual(['Denali']);
    expect(names(filterPlaces(all, { ...defaultFilters, query: ' zi ' }))).toEqual(['Zion']);
  });

  it('filters by region and supports the other sorts', () => {
    expect(names(filterPlaces(all, { ...defaultFilters, region: 'Utah', sort: 'name' }))).toEqual(['Arches', 'Zion']);
    expect(names(filterPlaces(all, { ...defaultFilters, sort: 'established' }))).toEqual(['Denali', 'Zion', 'Arches']);
    expect(names(filterPlaces(all, { ...defaultFilters, sort: 'size' }))).toEqual(['Denali', 'Zion', 'Arches']);
  });
});

describe('filter URL params', () => {
  it('round-trips and omits defaults', () => {
    const f = { query: 'utah', status: 'visited', region: 'Utah', sort: 'name' } as const;
    expect(filtersFromParams(filtersToParams(f))).toEqual(f);
    expect(filtersToParams(defaultFilters).toString()).toBe('');
  });

  it('still reads links that use the old state param', () => {
    expect(filtersFromParams(new URLSearchParams('state=Utah')).region).toBe('Utah');
  });

  it('falls back to defaults for unknown values', () => {
    expect(filtersFromParams(new URLSearchParams('status=bogus&sort=bogus'))).toEqual(defaultFilters);
  });
});
