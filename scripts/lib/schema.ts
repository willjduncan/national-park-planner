import { z } from 'zod';
import countriesFile from '../../content/countries.json';
import excursionTypesFile from '../../content/excursion-types.json';
import tipCategoriesFile from '../../content/tip-categories.json';

export const placeTypes = [
  'national-park',
  'national-monument',
  'state-park',
  'wilderness',
  'recreation-area',
  'peak',
  'international',
] as const;

const lngLat = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);

export const CountrySchema = z.strictObject({
  /** ISO 3166 code. */
  code: z.string().regex(/^[A-Z]{2}$/),
  name: z.string().min(1),
  /** For the middle of a sentence, when that differs: "the United States". */
  nameInText: z.string().min(1).optional(),
  /** What its regions are called, such as "States". */
  regionLabel: z.string().min(1),
  units: z.enum(['imperial', 'metric']),
  regions: z.array(z.string().min(1)).min(1),
  /** Map shortcuts as [southwest, northeast]. The first is the starting view. */
  mapViews: z.array(z.strictObject({ label: z.string().min(1), bounds: z.tuple([lngLat, lngLat]) })).min(1),
});

/** Every country we support, with its regions. Add one in content/countries.json. */
export const countries = z.array(CountrySchema).parse(countriesFile);

/** The country a place's slug belongs to. Slugs outside the US start with the country code. */
export function countryOf(placeSlug: string): string {
  return countries.find((c) => c.code !== 'US' && placeSlug.startsWith(`${c.code.toLowerCase()}-`))?.code ?? 'US';
}

export const ExcursionTypeSchema = z.strictObject({
  id: z.string().regex(/^[a-z-]+$/),
  name: z.string().min(1),
  /** Has its own page in the site's navigation. */
  featured: z.boolean().optional(),
});

/** Every kind of excursion. Add one in content/excursion-types.json. */
export const excursionTypes = z.array(ExcursionTypeSchema).min(1).parse(excursionTypesFile);

/**
 * What a park's tips can be shown for: every type, with hikes in two, so that short walks don't get hut advice.
 * The site tells which one an excursion is (web/src/lib/tips.ts).
 */
export const activities = excursionTypes.flatMap(({ id, name }) =>
  id === 'hike' ? [{ id: 'day-hike', name: 'Day hike' }, { id: 'overnight-hike', name: 'Overnight hike' }] : [{ id, name }],
);
/** Activity ids, in the same order as in storage. Missing means the default, and empty means none. */
const ShowOnSchema = z.array(z.enum(activities.map((a) => a.id))).transform((ids) => ids.toSorted()).optional();

/** The shape of a route. Miles are the whole way, which is one way for point-to-point. */
export const routeTypes = ['out-and-back', 'loop', 'lollipop', 'point-to-point'] as const;

export const hikeStyles = ['day-hike', 'overnight', 'multi-day', 'scramble', 'summit'] as const;

const year = z.number().int().min(1900).max(2100);
const slug = z.string().regex(/^[a-z0-9-]+$/);

/*
 * Shared facts, the same for everyone. Strict, so personal fields such as `rank`
 * can't creep back into these files.
 */

export const PlaceSchema = z
  .strictObject({
    name: z.string().min(1),
    slug,
    type: z.enum(placeTypes),
    npsCode: z.string().regex(/^[a-z]{4}$/).optional(),
    country: z.enum(countries.map((c) => c.code)),
    /** From that country's list in content/countries.json. */
    regions: z.array(z.string().min(1)).min(1),
    /** DOC's IDs for a New Zealand park: its land parcel, and its name in the DOC API. */
    docId: z.number().int().optional(),
    docName: z.string().optional(),
    /** The official page, when the source doesn't give one. */
    website: z.url().optional(),
    /** A Wikimedia Commons file, shown until the owner adds photos. */
    commonsPhoto: z.string().optional(),
    /** The photographer, when Commons doesn't list them in a readable way. */
    photoCredit: z.string().optional(),
    established: z.number().int().optional(),
    acres: z.number().positive().optional(),
    visitors2024M: z.number().nonnegative().optional(),
  })
  .superRefine((p, ctx) => {
    const known = countries.find((c) => c.code === p.country)?.regions ?? [];
    for (const r of p.regions) {
      if (!known.includes(r)) ctx.addIssue({ code: 'custom', path: ['regions'], message: `"${r}" is not a region of ${p.country}` });
    }
  })
  .refine((p) => p.country === 'US' || p.slug.startsWith(`${p.country.toLowerCase()}-`), {
    path: ['slug'],
    message: 'must start with the country code outside the US, such as nz-fiordland',
  })
  .refine((p) => p.country === 'US' || p.npsCode === undefined, {
    path: ['npsCode'],
    message: 'is only for US parks',
  })
  .refine((p) => (p.country === 'NZ') === (p.docId !== undefined && p.docName !== undefined), {
    path: ['docId'],
    message: 'and docName are needed for New Zealand parks, and only those',
  });

const CompanySchema = z.strictObject({ name: z.string().min(1), url: z.url({ protocol: /^https?$/ }).optional() });

/** Something anyone could do. Miles and gain are the listed route. The API checks the same rules (api/src/Api/Models/Excursion.cs). */
export const ExcursionSchema = z
  .strictObject({
    name: z.string().min(1).max(120),
    type: z.enum(excursionTypes.map((t) => t.id)),
    style: z.enum(hikeStyles).optional(),
    route: z.enum(routeTypes).optional(),
    miles: z.number().positive().optional(),
    gainFt: z.number().nonnegative().optional(),
    estHours: z.number().positive().optional(),
    /** Such as "4" or "3-4". */
    days: z.string().regex(/^[1-9]\d?(-[1-9]\d?)?$/).optional(),
    permit: z.string().max(300).optional(),
    /** In the order of sortMonths. Missing means any time of year. */
    bestMonths: z.array(z.int().min(1).max(12)).min(1).optional(),
    alltrails: z.url().optional(),
    /** A write-up elsewhere, for routes AllTrails doesn't list. */
    guide: z.url().optional(),
    /** Outside a park: where it is, such as "Marlborough Sounds". */
    area: z.string().min(1).max(120).optional(),
    /** Outside a park: the states or regions it's in, from content/countries.json. It can cross into another. */
    regions: z.array(z.string().min(1)).min(1).optional(),
    /** Where it starts, for the map. */
    location: z.strictObject({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional(),
    /** Written by hand, and not in storage yet. The import takes this off. */
    unsent: z.literal(true).optional(),
  })
  .refine((e) => (e.type === 'hike') === (e.style !== undefined), { path: ['style'], message: 'is needed for hikes, and only those' })
  .refine((e) => e.type !== 'hike' || e.miles !== undefined, { path: ['miles'], message: 'is needed for hikes' });

/** By slug, which is the park's plus "--" and a name. Outside the parks, it starts with the country's code in lower case instead. */
export const ExcursionsSchema = z.record(z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*--[a-z0-9]+(-[a-z0-9]+)*$/), ExcursionSchema);
export type Excursions = z.infer<typeof ExcursionsSchema>;

/**
 * What a tip or link can be about, in the order pages show them. "other" is for one with its own heading.
 * `showOn` lists the activities whose pages also show the park's tips about it. Missing means all of them.
 */
export const tipCategories = z
  .array(z.strictObject({ id: slug.refine((id) => id !== 'other'), name: z.string().min(1), showOn: ShowOnSchema }))
  .parse(tipCategoriesFile);

/** A useful link or a piece of advice about a park or an excursion. The API checks the same rules (api/src/Api/Models/Tip.cs). */
const TipSchema = z
  .strictObject({
    /** Set once it's in storage. */
    id: z.uuid().optional(),
    /** A link is something to open, and its text is a short note. A tip is something to read, and can have a link too. */
    kind: z.enum(['link', 'tip']),
    category: z.enum(['other', ...tipCategories.map((c) => c.id)]),
    /** Only for "other". */
    heading: z.string().min(1).max(60).optional(),
    text: z.string().min(1).max(2000).optional(),
    /** Such as a hut's booking page, or a shuttle company. */
    link: z.strictObject({ name: z.string().min(1).max(120), url: z.url({ protocol: /^https?$/ }) }).optional(),
    /** For a park's tip: where else it shows, when that isn't what its category says. */
    showOn: ShowOnSchema,
  })
  .refine((t) => (t.category === 'other') === (t.heading !== undefined), { path: ['heading'], message: 'is needed for "other", and only that' })
  .refine((t) => (t.kind === 'link' ? t.link : t.text), 'needs a link if it is a link, or text if it is a tip')
  .refine((t) => t.kind === 'tip' || (t.text ?? '').length <= 300, { path: ['text'], message: 'can be up to 300 characters for a link' });

/** Tips by the slug of the park or excursion they're about, or a country's code in lower case. */
export const TipsSchema = z.record(slug, z.array(TipSchema));
export type Tips = z.infer<typeof TipsSchema>;

/* One person's history. Today that is content/owner.json; later, records in storage. */

export const VisitSchema = z.strictObject({
  place: slug,
  rank: z.number().int().positive(),
  years: z.array(year),
  hikingRank: z.number().int().positive().optional(),
  notes: z.string().optional(),
  /** The id of the photo at the top of the park's page. */
  cover: z.uuid().optional(),
});

/** One time a person did an excursion. */
export const OutingSchema = z
  .strictObject({
    /** Set once it's in storage. */
    id: z.uuid().optional(),
    excursion: slug,
    year,
    date: z.iso.date().optional(),
    /** Started it but didn't finish. */
    partial: z.boolean().optional(),
    /** What the person actually did, when it differs from the listed route. */
    miles: z.number().positive().optional(),
    gainFt: z.number().nonnegative().optional(),
    rating: z.number().int().min(1).max(5).optional(),
    notes: z.string().optional(),
    /** The tour company used. It's on the outing because others may do the same trip with another one. */
    company: CompanySchema.optional(),
    /** The id of one of its photos. */
    cover: z.uuid().optional(),
  })
  .refine((o) => o.gainFt === undefined || o.miles !== undefined, 'gainFt needs miles too')
  .refine((o) => !o.date || o.date.startsWith(`${o.year}-`), { path: ['date'], message: 'must be in the outing\'s year' });

/** A record of a photo. The image files are in Blob Storage, with copies in photos-web/. */
export const PhotoSchema = z.strictObject({
  id: z.uuid(),
  place: slug,
  /** Missing when it's just of the park. It can be in another park, because a hike can cross into one, as Routeburn does. */
  outing: z.uuid().optional(),
  /** Local time where it was taken, such as "2021-06-15T11:53", or just the date. */
  takenAt: z.string().regex(/^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/).optional(),
  caption: z.string().optional(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** What the file was called on the phone or computer it came from. */
  originalName: z.string().optional(),
  createdAt: z.string().optional(),
});

export const ProfileSchema = z.strictObject({
  handle: slug,
  displayName: z.string().min(1),
  visits: z.array(VisitSchema),
  outings: z.array(OutingSchema),
  /** Added, changed and deleted only on the site. */
  photos: z.array(PhotoSchema),
});

/** What GET /api/users/{handle} returns, as saved in content/profile.json. */
export const PublicProfileSchema = z.object({
  handle: slug,
  displayName: z.string().min(1),
  photoBaseUrl: z.url(),
  visits: z.array(z.object({ place: slug, rank: z.number().int().positive(), years: z.array(year), coverPhotoId: z.string().optional() })),
  outings: z.array(z.object({ id: z.uuid(), excursion: slug, year, partial: z.boolean() })),
  photos: z.array(z.object({ id: z.string(), place: slug.optional(), outing: z.string().optional() })),
});

export type OwnerProfile = z.infer<typeof ProfileSchema>;
