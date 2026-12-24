import raw from '../generated/content.json';
import { hikesFor, placesFor, type CatalogPlace, type Hike, type Place, type Profile, type Trail } from '../lib/profile';

export type { EffortBand } from '../lib/effort';
export type { Hike, Place } from '../lib/profile';

/**
 * Sequoia and Kings Canyon share NPS code `seki`, so the snapshot gives them the
 * same coordinates. Move Kings Canyon to Grant Grove so both pins can be clicked.
 */
const coordinateOverrides: Record<string, [lat: number, lng: number]> = {
  'kings-canyon': [36.7468, -118.9637],
};

const content = raw as unknown as { places: CatalogPlace[]; trails: Trail[]; owner: Profile };

const catalog = content.places.map((p) => {
  if (!p.nps) return p;
  const [lat, lng] = coordinateOverrides[p.slug] ?? [Number(p.nps.latitude), Number(p.nps.longitude)];
  return { ...p, nps: { ...p.nps, latitude: lat, longitude: lng } };
});

/** The site shows its owner's history. */
export const places: Place[] = placesFor(catalog, content.owner);

export const hikes: Hike[] = hikesFor(content.trails, content.owner);

export const visitedCount = places.filter((p) => p.visited).length;

export function getPlace(slug: string): Place | undefined {
  return places.find((p) => p.slug === slug);
}

export function hikesAt(slug: string): Hike[] {
  return hikes.filter((h) => h.place === slug);
}

/** A photo to show: one of mine (WebP at several widths) or an NPS image. */
export interface Photo {
  src: string;
  srcSet?: string;
  alt: string;
  caption?: string;
  credit?: string;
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

/** My photos first (the first one is the hero); NPS images only when I have none. */
export function photosFor(place: Place): Photo[] {
  if (place.photos.length) return place.photos.map((id) => myPhoto(place, id));
  return (place.nps?.images ?? []).map((img) => ({
    src: img.url,
    alt: img.altText,
    caption: img.title,
    credit: img.credit || 'NPS',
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
  return place.nps?.images[0]?.url;
}

export const allRegions: string[] = [...new Set(places.flatMap((p) => p.regions))].sort();
