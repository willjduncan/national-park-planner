import type { PlaceDetails } from '../../web/src/lib/profile';

/**
 * New Zealand's Department of Conservation. DOC said some of its map service addresses
 * would change from April 2026, so they are all kept here.
 */
export const docUrls = {
  api: 'https://api.doc.govt.nz',
  parkBoundaries:
    'https://services1.arcgis.com/3JjYDyG3oajxU6HO/arcgis/rest/services/DOC_Public_Conservation_Land/FeatureServer/0/query',
};

export interface DocPark {
  name: string;
  location: { lat: number; lng: number };
  /** Tracks DOC lists in this park. Alerts are looked up by these. */
  trackIds: string[];
  /** A credited photo from Wikimedia Commons. */
  image?: PlaceDetails['images'][number];
}

/** content/doc/parks.json, keyed by place slug. */
export interface DocSnapshot {
  /** The date the data was fetched, which DOC asks us to show. */
  acquired: string;
  parks: Record<string, DocPark>;
}

/** Converts DOC data to the shape every source shares. */
export function detailsFromDoc(park: DocPark, acquired: string, website?: string): PlaceDetails {
  const date = new Date(`${acquired}T00:00:00Z`).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });
  return {
    source: 'DOC',
    location: park.location,
    officialUrl: website,
    fees: [],
    images: park.image ? [park.image] : [],
    attribution: `Crown Copyright: Department of Conservation Te Papa Atawhai ${acquired.slice(0, 4)}. Data from ${date}, and may be out of date.`,
  };
}

const allowedLicenses = /^(CC BY(-SA)? \d\.\d|CC0|Public domain)$/;

/** Builds a photo credit, or throws when the photo's license doesn't allow reuse here. */
export function commonsCredit(file: string, license: string, artist: string): string {
  if (!allowedLicenses.test(license)) throw new Error(`${file}: license "${license}" is not one we use`);
  if (!artist && license.startsWith('CC BY')) throw new Error(`${file}: no photographer listed. Set photoCredit.`);
  return `${artist ? `${artist}, ` : ''}${license}, via Wikimedia Commons`;
}
