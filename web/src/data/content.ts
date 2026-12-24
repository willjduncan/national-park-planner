import raw from '../generated/content.json';

export interface NpsImage {
  url: string;
  altText: string;
  title: string;
  credit: string;
}

export interface NpsFee {
  title: string;
  cost: string;
  description: string;
}

export interface NpsPark {
  parkCode: string;
  fullName: string;
  description: string;
  latitude: number;
  longitude: number;
  url: string;
  directionsUrl: string;
  weatherInfo: string;
  states: string;
  entranceFees: NpsFee[];
  images: NpsImage[];
}

export interface Place {
  name: string;
  slug: string;
  type: string;
  npsCode?: string;
  states: string[];
  established?: number;
  acres?: number;
  visitors2024M?: number;
  visited: boolean;
  rank?: number;
  yearsVisited: number[];
  hikingRank?: number | null;
  photos: string[];
  notes: string;
  nps: NpsPark | null;
}

export type EffortBand = 'Easy' | 'Moderate' | 'Hard' | 'Very hard' | 'Brutal';

export interface Hike {
  slug: string;
  name: string;
  place: string;
  type: 'day-hike' | 'overnight' | 'multi-day' | 'scramble' | 'summit';
  miles: number;
  gainFt?: number;
  estHours?: number;
  permit?: string;
  bestSeason?: ('winter' | 'spring' | 'summer' | 'fall')[];
  alltrails?: string;
  guide?: string;
  partial: boolean;
  completed: number[];
  myRating?: number;
  photos: string[];
  effort: number | null;
  effortBand: EffortBand | null;
  notes: string;
}

/**
 * Sequoia and Kings Canyon share NPS code `seki`, so the snapshot gives them the
 * same coordinates. Move Kings Canyon to Grant Grove so both pins can be clicked.
 */
const coordinateOverrides: Record<string, [lat: number, lng: number]> = {
  'kings-canyon': [36.7468, -118.9637],
};

const content = raw as unknown as { places: Place[]; hikes: Hike[] };

export const places: Place[] = content.places.map((p) => {
  if (!p.nps) return p;
  const [lat, lng] = coordinateOverrides[p.slug] ?? [Number(p.nps.latitude), Number(p.nps.longitude)];
  return { ...p, nps: { ...p.nps, latitude: lat, longitude: lng } };
});

export const hikes: Hike[] = content.hikes;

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

export const allStates: string[] = [...new Set(places.flatMap((p) => p.states))].sort();
