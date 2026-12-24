import type { PlaceDetails } from '../../web/src/lib/profile';

/** The subset of the NPS /parks response we keep in content/nps/parks.json. */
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
  entranceFees: { title: string; cost: string; description: string }[];
  images: { url: string; altText: string; title: string; credit: string }[];
}

/**
 * Sequoia and Kings Canyon share NPS code `seki`, so they get the same coordinates.
 * Move Kings Canyon to Grant Grove so both pins can be clicked.
 */
const locationOverrides: Record<string, PlaceDetails['location']> = {
  'kings-canyon': { lat: 36.7468, lng: -118.9637 },
};

/** Converts NPS data to the shape every source shares. */
export function detailsFromNps(slug: string, park: NpsPark): PlaceDetails {
  return {
    source: 'NPS',
    location: locationOverrides[slug] ?? { lat: park.latitude, lng: park.longitude },
    description: park.description || undefined,
    weatherInfo: park.weatherInfo || undefined,
    officialUrl: park.url || undefined,
    directionsUrl: park.directionsUrl || undefined,
    fees: park.entranceFees.map((f) => ({ title: f.title.replace(/^Entrance - /, ''), usd: Number(f.cost) })),
    images: park.images.map((i) => ({ url: i.url, alt: i.altText, title: i.title, credit: i.credit || 'NPS' })),
  };
}
