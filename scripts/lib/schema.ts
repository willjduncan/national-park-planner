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

export const hikeTypes = ['day-hike', 'overnight', 'multi-day', 'scramble', 'summit'] as const;

const year = z.number().int().min(1990).max(2100);

export const PlaceSchema = z.object({
  name: z.string().min(1),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  type: z.enum(placeTypes),
  npsCode: z.string().regex(/^[a-z]{4}$/).optional(),
  states: z.array(z.string()).min(1),
  established: z.number().int().optional(),
  acres: z.number().positive().optional(),
  visitors2024M: z.number().nonnegative().optional(),
  visited: z.boolean(),
  rank: z.number().int().positive().optional(),
  yearsVisited: z.array(year).default([]),
  hikingRank: z.number().int().positive().nullable().optional(),
  photos: z.array(z.string()).default([]),
});

export const HikeSchema = z.object({
  name: z.string().min(1),
  place: z.string().regex(/^[a-z0-9-]+$/),
  type: z.enum(hikeTypes),
  miles: z.number().positive(),
  gainFt: z.number().nonnegative().optional(),
  estHours: z.number().positive().optional(),
  permit: z.string().optional(),
  bestSeason: z.array(z.enum(['winter', 'spring', 'summer', 'fall'])).optional(),
  alltrails: z.url().optional(),
  /** A write-up elsewhere, for routes AllTrails doesn't list. */
  guide: z.url().optional(),
  /** I started this route but didn't finish it. */
  partial: z.boolean().default(false),
  completed: z.array(year).default([]),
  myRating: z.number().int().min(1).max(5).optional(),
  photos: z.array(z.string()).default([]),
});

export type PlaceFrontmatter = z.infer<typeof PlaceSchema>;
export type HikeFrontmatter = z.infer<typeof HikeSchema>;
