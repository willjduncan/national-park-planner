import raw from '../generated/content.json';
import {
  hikesFor,
  otherExcursionsFor,
  placesFor,
  type CatalogPlace,
  type Country,
  type DoneExcursion,
  type Excursion,
  type ExcursionType,
  type Hike,
  type Place,
  type Profile,
  type ProfilePhoto,
} from '../lib/profile';
import { countrySlug, isCountrySlug } from '../lib/countries';
import { listExcursions, whereabouts, type Excursions } from '../lib/excursions';
import type { Activity, TipCategory, Tips } from '../lib/tips';

export type { EffortBand } from '../lib/effort';
export type { DoneExcursion, Hike, Place } from '../lib/profile';

/* Shared facts, the same for everyone and fixed when the site is built. */

const content = raw as unknown as {
  countries: Country[];
  excursionTypes: ExcursionType[];
  activities: Activity[];
  tipCategories: TipCategory[];
  places: CatalogPlace[];
  excursions: Excursions;
  tips: Tips;
  profile: Profile;
};

export const countries = content.countries;

export function getCountry(code: string): Country {
  const country = countries.find((c) => c.code === code);
  if (!country) throw new Error(`Unknown country "${code}"`);
  return country;
}

/** @param slug a park's, or a country's for what's outside its parks */
export function countryOfPlace(slug: string): string | undefined {
  return content.places.find((p) => p.slug === slug)?.country ?? countries.find((c) => countrySlug(c.code) === slug)?.code;
}

export const { excursionTypes } = content;

/** Such as "Boat trip". */
export const typeName = (id: string) => content.excursionTypes.find((t) => t.id === id)?.name ?? id;

export const { activities, tipCategories } = content;

/** Regions with at least one park, for the filter. */
export function regionsIn(country: string): string[] {
  const regions = content.places.filter((p) => p.country === country).flatMap((p) => p.regions);
  return [...new Set(regions)].sort((a, b) => a.localeCompare(b));
}

/** The owner's history when the site was built. The API may have something newer (see DataProvider). */
export const savedProfile = content.profile;
export const savedTips = content.tips;
export const savedExcursions = content.excursions;

/** A photo to show: one of mine (WebP at several widths) or one from the place's source. */
export interface Photo {
  /** Only on mine, which can be moved or deleted. */
  id?: string;
  src: string;
  srcSet?: string;
  alt: string;
  caption?: string;
  credit?: string;
  creditUrl?: string;
}

const PHOTO_WIDTHS = [480, 1024, 1600];

/** The shared facts as one person sees them. */
export function dataFor(profile: Profile, tips: Tips, excursions: Excursions) {
  const listed: Excursion[] = listExcursions(excursions);
  const listedBySlug = new Map(listed.map((e) => [e.slug, e]));
  const places: Place[] = placesFor(content.places, profile);
  const placeBySlug = new Map(places.map((p) => [p.slug, p]));
  const hikes: Hike[] = hikesFor(listed, profile);
  const otherExcursions: DoneExcursion[] = otherExcursionsFor(listed, profile);
  const excursionBySlug = new Map<string, DoneExcursion>([...hikes, ...otherExcursions].map((e) => [e.slug, e]));

  const placesIn = (country: string) => places.filter((p) => p.country === country);
  const getPlace = (slug: string) => placeBySlug.get(slug);

  const photoUrl = (id: string, width: number) => `${profile.photoBaseUrl}${id}-${width}.webp`;
  const toPhoto = (p: ProfilePhoto, alt: string): Photo => ({
    id: p.id,
    src: photoUrl(p.id, 1024),
    srcSet: PHOTO_WIDTHS.map((w) => `${photoUrl(p.id, w)} ${w}w`).join(', '),
    alt,
    caption: p.caption,
  });

  /** My photos first (the first one is the hero); the source's images only when I have none. */
  const photosFor = (place: Place): Photo[] => {
    if (place.photos.length) return place.photos.map((p) => toPhoto(p, place.name));
    return (place.details?.images ?? []).map((img) => ({
      src: img.url,
      alt: img.alt,
      caption: img.title,
      credit: img.credit,
      creditUrl: img.creditUrl,
    }));
  };

  return {
    profile,
    placesIn,
    visitedCountIn: (country: string) => placesIn(country).filter((p) => p.visited).length,
    getPlace,

    /** A hike or anything else there is a page for, done or not. */
    getListed: (slug: string) => listedBySlug.get(slug),
    listedAt: (place: string) => listed.filter((e) => e.place === place),

    /** A hike or anything else I've done. */
    getExcursion: (slug: string) => excursionBySlug.get(slug),
    hikesAt: (slug: string) => hikes.filter((h) => h.place === slug),
    hikesIn: (country: string) => hikes.filter((h) => countryOfPlace(h.place) === country),

    /** Tours, viewpoints and anything else done here that isn't a hike. */
    otherExcursionsAt: (slug: string) => otherExcursions.filter((e) => e.place === slug),
    otherExcursionsIn: (country: string) => otherExcursions.filter((e) => countryOfPlace(e.place) === country),

    /** Everything outside the parks, done or not. */
    beyondIn: (country: string) =>
      listed.filter((e) => e.place === countrySlug(country)).map((e) => ({ ...e, done: excursionBySlug.has(e.slug), years: excursionBySlug.get(e.slug)?.completed ?? [] })),

    /** Its park, or where it is outside the parks. */
    whereIs: (e: Excursion) => (isCountrySlug(e.place) ? whereabouts(e) : (getPlace(e.place)?.name ?? e.place)),

    /** Practical advice about a country (see countrySlug), a park or an excursion. */
    tipsFor: (slug: string) => tips[slug] ?? [],

    photosFor,
    photosForExcursion: (e: DoneExcursion) => e.photos.map((p) => toPhoto(p, e.name)),

    /** An excursion's cover, or its park's when it has no photos. */
    coverFor(e: DoneExcursion): Photo | undefined {
      if (e.photos.length) return toPhoto(e.photos[0], e.name);
      const place = getPlace(e.place);
      return place && photosFor(place).at(0);
    },

    /** A small image for list rows. */
    thumbnailFor(place: Place): string | undefined {
      if (place.photos.length) return photoUrl(place.photos[0].id, 480);
      const image = place.details?.images[0];
      return image?.thumbUrl ?? image?.url;
    },
    thumbnailForExcursion(slug: string): string | undefined {
      const photo = excursionBySlug.get(slug)?.photos.at(0);
      return photo && photoUrl(photo.id, 480);
    },
  };
}
