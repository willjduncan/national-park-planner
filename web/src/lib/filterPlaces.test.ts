import { describe, expect, it } from 'vitest';
import type { Place } from '../data/content';
import { activityOptions, defaultFilters, filterBeyond, filterPlaces, filtersFromParams, filtersToParams, regionOptions } from './filterPlaces';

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

const activitiesAt = (slug: string) => ({ zion: ['hike', 'hike', 'tour'], arches: ['hike'] })[slug] ?? [];

const names = (ps: Place[]) => ps.map((p) => p.name);

describe('filterPlaces', () => {
  it('sorts by rank with unranked places last', () => {
    expect(names(filterPlaces(all, defaultFilters, activitiesAt))).toEqual(['Zion', 'Arches', 'Denali']);
  });

  it('filters by visit status', () => {
    expect(names(filterPlaces(all, { ...defaultFilters, status: 'not-visited' }, activitiesAt))).toEqual(['Denali']);
    expect(names(filterPlaces(all, { ...defaultFilters, status: 'visited' }, activitiesAt))).toEqual(['Zion', 'Arches']);
  });

  it('matches the query against names and regions, ignoring case', () => {
    expect(names(filterPlaces(all, { ...defaultFilters, query: 'ALAS' }, activitiesAt))).toEqual(['Denali']);
    expect(names(filterPlaces(all, { ...defaultFilters, query: ' zi ' }, activitiesAt))).toEqual(['Zion']);
  });

  it('filters by region and supports the other sorts', () => {
    expect(names(filterPlaces(all, { ...defaultFilters, region: 'Utah', sort: 'name' }, activitiesAt))).toEqual(['Arches', 'Zion']);
    expect(names(filterPlaces(all, { ...defaultFilters, sort: 'established' }, activitiesAt))).toEqual(['Denali', 'Zion', 'Arches']);
    expect(names(filterPlaces(all, { ...defaultFilters, sort: 'size' }, activitiesAt))).toEqual(['Denali', 'Zion', 'Arches']);
  });

  it('keeps the parks where an activity is listed', () => {
    expect(names(filterPlaces(all, { ...defaultFilters, activity: 'hike' }, activitiesAt))).toEqual(['Zion', 'Arches']);
    expect(names(filterPlaces(all, { ...defaultFilters, activity: 'tour' }, activitiesAt))).toEqual(['Zion']);
    expect(names(filterPlaces(all, { ...defaultFilters, activity: 'caving' }, activitiesAt))).toEqual([]);
  });
});

describe('filter URL params', () => {
  it('round-trips and omits defaults', () => {
    const f = { show: 'all', query: 'utah', status: 'visited', region: 'Utah', activity: 'rafting', sort: 'name' } as const;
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

describe('filterBeyond', () => {
  const trips = [
    { slug: 'us--zebra', place: 'us', name: 'Zebra Slot Canyon', type: 'hike', area: 'Grand Staircase-Escalante', regions: ['Utah'], done: true },
    { slug: 'us--monument-valley', place: 'us', name: 'Monument Valley', type: 'horseback-riding', regions: ['Utah', 'Arizona'], done: false },
  ];
  const slugs = (f: Partial<typeof defaultFilters>) => filterBeyond(trips, { ...defaultFilters, ...f }).map((e) => e.slug);

  it('finds a place under every state it is in', () => {
    expect(slugs({})).toEqual(['us--monument-valley', 'us--zebra']);
    expect(slugs({ region: 'Arizona' })).toEqual(['us--monument-valley']);
    expect(slugs({ region: 'Utah' })).toHaveLength(2);
  });

  it('filters by activity, along with the rest', () => {
    expect(slugs({ activity: 'hike' })).toEqual(['us--zebra']);
    expect(slugs({ activity: 'hike', region: 'Arizona' })).toEqual([]);
  });

  it('searches names, areas and states, and filters by whether it was done', () => {
    expect(slugs({ query: 'escalante' })).toEqual(['us--zebra']);
    expect(slugs({ query: 'arizona' })).toEqual(['us--monument-valley']);
    expect(slugs({ status: 'visited' })).toEqual(['us--zebra']);
    expect(slugs({ status: 'not-visited' })).toEqual(['us--monument-valley']);
  });
});

describe('regionOptions', () => {
  it('lists each region once, including ones without a park', () => {
    expect(regionOptions([zion, arches, { regions: ['Nebraska'] }, { regions: ['Utah', 'Arizona'] }, {}], '')).toEqual(['Arizona', 'Nebraska', 'Utah']);
  });

  it('keeps the chosen region, so it can be cleared after switching views', () => {
    expect(regionOptions([denali], 'Nebraska')).toEqual(['Alaska', 'Nebraska']);
    expect(regionOptions([denali], 'Alaska')).toEqual(['Alaska']);
  });
});

describe('activityOptions', () => {
  const types = [{ id: 'hike', name: 'Hike' }, { id: 'rafting', name: 'Rafting' }, { id: 'caving', name: 'Caving' }];
  const ids = (listed: string[], chosen = '') => activityOptions(types, listed, chosen).map((t) => t.id);

  it('lists each activity once, in its usual order, and only when there is one', () => {
    expect(ids(['caving', 'hike', 'hike'])).toEqual(['hike', 'caving']);
  });

  it('keeps the chosen activity, so it can be cleared after switching views', () => {
    expect(ids(['hike'], 'rafting')).toEqual(['hike', 'rafting']);
  });
});
