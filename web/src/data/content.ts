import raw from '../generated/content.json';
import { hikesFor, otherExcursionsFor, placesFor, type CatalogPlace, type Country, type Excursion, type ExcursionType, type Hike, type Place, type Profile } from '../lib/profile';

export type { EffortBand } from '../lib/effort';
export type { Hike, Place } from '../lib/profile';

const content = raw as unknown as {
  countries: Country[];
  excursionTypes: ExcursionType[];
  places: CatalogPlace[];
  excursions: Excursion[];
  owner: Profile;
};

export const countries = content.countries;

export function getCountry(code: string): Country {
  const country = countries.find((c) => c.code === code);
  if (!country) throw new Error(`Unknown country "${code}"`);
  return country;
}

/** The site shows its owner's history. */
export const places: Place[] = placesFor(content.places, content.owner);

export const hikes: Hike[] = hikesFor(content.excursions, content.owner);

const otherExcursions = otherExcursionsFor(content.excursions, content.owner);

export function placesIn(country: string): Place[] {
  return places.filter((p) => p.country === country);
}

export function visitedCountIn(country: string): number {
  return placesIn(country).filter((p) => p.visited).length;
}

export function getPlace(slug: string): Place | undefined {
  return places.find((p) => p.slug === slug);
}

export function hikesAt(slug: string): Hike[] {
  return hikes.filter((h) => h.place === slug);
}

/** Tours, viewpoints and anything else done here that isn't a hike. */
export function otherExcursionsAt(slug: string) {
  return otherExcursions
    .filter((e) => e.place === slug)
    .map((e) => ({ ...e, typeName: content.excursionTypes.find((t) => t.id === e.type)!.name }));
}

export function hikesIn(country: string): Hike[] {
  return hikes.filter((h) => getPlace(h.place)?.country === country);
}

/** A photo to show: one of mine (WebP at several widths) or one from the place's source. */
export interface Photo {
  src: string;
  srcSet?: string;
  alt: string;
  caption?: string;
  credit?: string;
  creditUrl?: string;
}

const PHOTO_WIDTHS = [480, 1024, 1600];

function myPhoto(place: Place, id: string): Photo {
  const base = `/photos/${place.slug}/${id}`;
  return {
    src: `${base}-1024.webp`,
    srcSet: PHOTO_WIDTHS.map((w) => `${base}-${w}.webp ${w}w`).join(', '),
    alt: `${place.name}`,
  };
}

/** My photos first (the first one is the hero); the source's images only when I have none. */
export function photosFor(place: Place): Photo[] {
  if (place.photos.length) return place.photos.map((id) => myPhoto(place, id));
  return (place.details?.images ?? []).map((img) => ({
    src: img.url,
    alt: img.alt,
    caption: img.title,
    credit: img.credit,
    creditUrl: img.creditUrl,
  }));
}

/** The photos picked for one hike. Ids refer to its place's photos. */
export function photosForHike(hike: Hike): Photo[] {
  const place = getPlace(hike.place);
  return place ? hike.photos.map((id) => ({ ...myPhoto(place, id), alt: hike.name })) : [];
}

/** A small image for list rows. */
export function thumbnailFor(place: Place): string | undefined {
  if (place.photos.length) return `/photos/${place.slug}/${place.photos[0]}-480.webp`;
  const image = place.details?.images[0];
  return image?.thumbUrl ?? image?.url;
}

/** Regions with at least one park, for the filter. */
export function regionsIn(country: string): string[] {
  return [...new Set(placesIn(country).flatMap((p) => p.regions))].sort((a, b) => a.localeCompare(b));
}
