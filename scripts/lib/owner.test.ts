import { describe, expect, it } from 'vitest';
import { logOuting, recordVisit, slugify } from './owner';
import { ExcursionSchema, OutingSchema, PlaceSchema, type OwnerProfile } from './schema';

const owner = (): OwnerProfile => ({
  handle: 'owner',
  displayName: 'Owner',
  visits: [{ place: 'zion', rank: 4, years: [2021], photos: ['img-1'] }],
  outings: [],
});

describe('recordVisit', () => {
  it('ranks a first visit last', () => {
    const o = owner();
    expect(recordVisit(o, 'olympic', 2027)).toEqual({ first: true, rank: 5 });
    expect(o.visits[1]).toEqual({ place: 'olympic', rank: 5, years: [2027], photos: [] });
  });

  it('ranks each country separately', () => {
    const o = owner();
    expect(recordVisit(o, 'nz-tongariro', 2025).rank).toBe(1);
    expect(recordVisit(o, 'nz-fiordland', 2025).rank).toBe(2);
    expect(recordVisit(o, 'olympic', 2027).rank).toBe(5);
  });

  it('adds a return visit once, in order, and keeps the rank and photos', () => {
    const o = owner();
    recordVisit(o, 'zion', 2009);
    expect(recordVisit(o, 'zion', 2009)).toEqual({ first: false, rank: 4 });
    expect(o.visits).toEqual([{ place: 'zion', rank: 4, years: [2009, 2021], photos: ['img-1'] }]);
  });
});

describe('logOuting', () => {
  it('logs each year separately, and once', () => {
    const o = owner();
    expect(logOuting(o, 'zion--narrows', 2026)).toBe(true);
    expect(logOuting(o, 'zion--narrows', 2021, { partial: true })).toBe(true);
    expect(logOuting(o, 'zion--narrows', 2021, { rating: 5 })).toBe(false);
    expect(o.outings).toEqual([
      { excursion: 'zion--narrows', year: 2021, partial: true, photos: [] },
      { excursion: 'zion--narrows', year: 2026, photos: [] },
    ]);
  });
});

describe('schemas', () => {
  it('rejects personal fields in a shared place file', () => {
    const place = { name: 'Zion', slug: 'zion', type: 'national-park', country: 'US', regions: ['Utah'] };
    expect(PlaceSchema.safeParse(place).success).toBe(true);
    expect(PlaceSchema.safeParse({ ...place, rank: 4 }).success).toBe(false);
  });

  it('needs a country prefix and no NPS code outside the US', () => {
    const park = { name: 'Fiordland', slug: 'nz-fiordland', type: 'national-park', country: 'NZ', regions: ['Southland'], docId: 1, docName: 'Fiordland National Park' };
    expect(PlaceSchema.safeParse(park).success).toBe(true);
    expect(PlaceSchema.safeParse({ ...park, slug: 'fiordland' }).success).toBe(false);
    expect(PlaceSchema.safeParse({ ...park, npsCode: 'zion' }).success).toBe(false);
    expect(PlaceSchema.safeParse({ ...park, country: 'XX' }).success).toBe(false);
    expect(PlaceSchema.safeParse({ ...park, docId: undefined }).success).toBe(false);
    expect(PlaceSchema.safeParse({ ...park, regions: ['Utah'] }).success).toBe(false);
  });

  it('rejects a gain without the miles it goes with', () => {
    expect(OutingSchema.safeParse({ excursion: 'a', year: 2021, gainFt: 10, photos: [] }).success).toBe(false);
  });

  it('rejects a date outside the outing’s year', () => {
    const outing = { excursion: 'a', year: 2021, photos: [] };
    expect(OutingSchema.safeParse({ ...outing, date: '2021-06-15' }).success).toBe(true);
    expect(OutingSchema.safeParse({ ...outing, date: '2022-06-15' }).success).toBe(false);
  });

  it('needs a style and miles for hikes only', () => {
    const base = { name: 'A', place: 'zion' };
    expect(ExcursionSchema.safeParse({ ...base, type: 'hike', style: 'day-hike', miles: 3 }).success).toBe(true);
    expect(ExcursionSchema.safeParse({ ...base, type: 'hike', style: 'day-hike' }).success).toBe(false);
    expect(ExcursionSchema.safeParse({ ...base, type: 'hike', miles: 3 }).success).toBe(false);
    expect(ExcursionSchema.safeParse({ ...base, type: 'tour' }).success).toBe(true);
    expect(ExcursionSchema.safeParse({ ...base, type: 'tour', style: 'day-hike' }).success).toBe(false);
    expect(ExcursionSchema.safeParse({ ...base, type: 'juggling' }).success).toBe(false);
  });
});

it('slugifies names with accents and apostrophes', () => {
  expect(slugify("Devil's Garden")).toBe('devils-garden');
  expect(slugify('Mount ʻAlava')).toBe('mount-alava');
  expect(slugify('Pīpīwai Trail')).toBe('pipiwai-trail');
});
