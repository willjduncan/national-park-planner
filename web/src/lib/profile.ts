import { effortBand, effortScore, type EffortBand } from './effort';

export interface Country {
  code: string;
  name: string;
  /** What its regions are called, such as "States". */
  regionLabel: string;
  units: 'imperial' | 'metric';
  regions: string[];
  /** Map shortcuts as [southwest, northeast]. The first is the starting view. */
  mapViews: { label: string; bounds: [[lng: number, lat: number], [lng: number, lat: number]] }[];
}

/**
 * What an outside source, such as the NPS, says about a place. Each source has an
 * adapter in scripts/lib that converts its data to this. Only the location is certain.
 */
export interface PlaceDetails {
  /** Short name of the source, shown in links to it. */
  source: string;
  location: { lat: number; lng: number };
  description?: string;
  weatherInfo?: string;
  officialUrl?: string;
  directionsUrl?: string;
  fees: { title: string; usd: number }[];
  images: {
    url: string;
    /** A small version for lists. */
    thumbUrl?: string;
    alt: string;
    title: string;
    credit: string;
    /** Where the photo and its license are described. */
    creditUrl?: string;
  }[];
  /** A credit line the source asks for. */
  attribution?: string;
}

/** Shared facts about a place, the same for everyone. */
export interface CatalogPlace {
  name: string;
  slug: string;
  type: string;
  npsCode?: string;
  /** A code from content/countries.json. */
  country: string;
  regions: string[];
  established?: number;
  acres?: number;
  visitors2024M?: number;
  details: PlaceDetails | null;
}

/** Shared facts about a trail. Miles and gain are the listed route. */
export interface Trail {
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
}

export interface Visit {
  place: string;
  rank: number;
  years: number[];
  hikingRank?: number;
  notes?: string;
  photos: string[];
}

export interface HikeLog {
  trail: string;
  years: number[];
  partial?: boolean;
  /** What the person did, when it differs from the listed route. */
  miles?: number;
  gainFt?: number;
  rating?: number;
  notes?: string;
  photos: string[];
}

/** One person's history. */
export interface Profile {
  handle: string;
  displayName: string;
  visits: Visit[];
  hikes: HikeLog[];
}

/** A place as one person sees it: shared facts plus their history there. */
export interface Place extends CatalogPlace {
  visited: boolean;
  rank?: number;
  yearsVisited: number[];
  hikingRank?: number;
  photos: string[];
  notes: string;
}

/** A trail one person has hiked, with their numbers where they differ. */
export interface Hike extends Trail {
  partial: boolean;
  completed: number[];
  myRating?: number;
  photos: string[];
  effort: number | null;
  effortBand: EffortBand | null;
  notes: string;
}

export function placesFor(catalog: CatalogPlace[], profile: Profile): Place[] {
  const visits = new Map(profile.visits.map((v) => [v.place, v]));
  return catalog.map((place) => {
    const v = visits.get(place.slug);
    return {
      ...place,
      visited: v !== undefined,
      rank: v?.rank,
      yearsVisited: v?.years ?? [],
      hikingRank: v?.hikingRank,
      photos: v?.photos ?? [],
      notes: v?.notes ?? '',
    };
  });
}

export function hikesFor(trails: Trail[], profile: Profile): Hike[] {
  const bySlug = new Map(trails.map((t) => [t.slug, t]));
  return profile.hikes.flatMap((log) => {
    const trail = bySlug.get(log.trail);
    if (!trail) return [];
    // Miles and gain go together: someone who walked 3 miles of a 30-mile trail
    // didn't climb the whole trail's gain, so an unknown gain stays unknown.
    const { miles, gainFt } = log.miles === undefined ? trail : log;
    const effort = effortScore(miles!, gainFt);
    return [
      {
        ...trail,
        miles: miles!,
        gainFt,
        partial: log.partial ?? false,
        completed: log.years,
        myRating: log.rating,
        photos: log.photos,
        effort,
        effortBand: effortBand(effort),
        notes: log.notes ?? '',
      },
    ];
  });
}
