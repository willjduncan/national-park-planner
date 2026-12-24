import { z } from 'zod';

export const placeTypes = [
  'national-park',
  'national-monument',
  'state-park',
  'wilderness',
  'recreation-area',
  'peak',
  'international',
] as const;

export const trailTypes = ['day-hike', 'overnight', 'multi-day', 'scramble', 'summit'] as const;

const year = z.number().int().min(1990).max(2100);
const slug = z.string().regex(/^[a-z0-9-]+$/);

/*
 * Shared facts, the same for everyone. Strict, so personal fields such as `rank`
 * can't creep back into these files.
 */

export const PlaceSchema = z.strictObject({
  name: z.string().min(1),
  slug,
  type: z.enum(placeTypes),
  npsCode: z.string().regex(/^[a-z]{4}$/).optional(),
  states: z.array(z.string()).min(1),
  established: z.number().int().optional(),
  acres: z.number().positive().optional(),
  visitors2024M: z.number().nonnegative().optional(),
});

export const TrailSchema = z.strictObject({
  name: z.string().min(1),
  place: slug,
  type: z.enum(trailTypes),
  miles: z.number().positive(),
  gainFt: z.number().nonnegative().optional(),
  estHours: z.number().positive().optional(),
  permit: z.string().optional(),
  bestSeason: z.array(z.enum(['winter', 'spring', 'summer', 'fall'])).optional(),
  alltrails: z.url().optional(),
  /** A write-up elsewhere, for routes AllTrails doesn't list. */
  guide: z.url().optional(),
});

/* One person's history. Today that is content/owner.json; later, records in storage. */

export const VisitSchema = z.strictObject({
  place: slug,
  rank: z.number().int().positive(),
  years: z.array(year),
  hikingRank: z.number().int().positive().optional(),
  notes: z.string().optional(),
  /** Photo ids. The first is the park's hero image. */
  photos: z.array(z.string()),
});

export const HikeLogSchema = z
  .strictObject({
    trail: slug,
    years: z.array(year),
    /** Started this route but didn't finish it. */
    partial: z.boolean().optional(),
    /** What the person actually did, when it differs from the listed route. */
    miles: z.number().positive().optional(),
    gainFt: z.number().nonnegative().optional(),
    rating: z.number().int().min(1).max(5).optional(),
    notes: z.string().optional(),
    /** Ids from the park's photos. */
    photos: z.array(z.string()),
  })
  .refine((h) => h.gainFt === undefined || h.miles !== undefined, 'gainFt needs miles too');

export const ProfileSchema = z.strictObject({
  handle: slug,
  displayName: z.string().min(1),
  visits: z.array(VisitSchema),
  hikes: z.array(HikeLogSchema),
});

export type OwnerProfile = z.infer<typeof ProfileSchema>;
