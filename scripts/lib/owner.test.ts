import { describe, expect, it } from 'vitest';
import { logHike, recordVisit, slugify } from './owner';
import { HikeLogSchema, PlaceSchema, type OwnerProfile } from './schema';

const owner = (): OwnerProfile => ({
  handle: 'will',
  displayName: 'Will',
  visits: [{ place: 'zion', rank: 4, years: [2021], photos: ['img-1'] }],
  hikes: [],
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

describe('logHike', () => {
  it('logs once, then only adds years', () => {
    const o = owner();
    expect(logHike(o, 'zion--narrows', 2021, { partial: true })).toBe(true);
    expect(logHike(o, 'zion--narrows', 2026)).toBe(false);
    expect(o.hikes).toEqual([{ trail: 'zion--narrows', years: [2021, 2026], partial: true, photos: [] }]);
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
    expect(HikeLogSchema.safeParse({ trail: 'a', years: [2021], gainFt: 10, photos: [] }).success).toBe(false);
  });
});

it('slugifies names with accents and apostrophes', () => {
  expect(slugify("Devil's Garden")).toBe('devils-garden');
  expect(slugify('Mount ʻAlava')).toBe('mount-alava');
  expect(slugify('Pīpīwai Trail')).toBe('pipiwai-trail');
});
