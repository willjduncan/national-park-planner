import { describe, expect, it } from 'vitest';
import { ExcursionSchema, OutingSchema, PlaceSchema } from './schema';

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
    expect(OutingSchema.safeParse({ excursion: 'a', year: 2021, gainFt: 10 }).success).toBe(false);
  });

  it('rejects a date outside the outing’s year', () => {
    const outing = { excursion: 'a', year: 2021 };
    expect(OutingSchema.safeParse({ ...outing, date: '2021-06-15' }).success).toBe(true);
    expect(OutingSchema.safeParse({ ...outing, date: '2022-06-15' }).success).toBe(false);
  });

  it('needs a style and miles for hikes only', () => {
    const base = { name: 'A' };
    expect(ExcursionSchema.safeParse({ ...base, type: 'hike', style: 'day-hike', miles: 3 }).success).toBe(true);
    expect(ExcursionSchema.safeParse({ ...base, type: 'hike', style: 'day-hike' }).success).toBe(false);
    expect(ExcursionSchema.safeParse({ ...base, type: 'hike', miles: 3 }).success).toBe(false);
    expect(ExcursionSchema.safeParse({ ...base, type: 'tour' }).success).toBe(true);
    expect(ExcursionSchema.safeParse({ ...base, type: 'tour', style: 'day-hike' }).success).toBe(false);
    expect(ExcursionSchema.safeParse({ ...base, type: 'juggling' }).success).toBe(false);
  });
});
