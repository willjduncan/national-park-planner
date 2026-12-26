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

/** A kind of excursion, such as a hike or a tour. */
export interface ExcursionType {
  id: string;
  name: string;
  featured?: boolean;
}

/** Something anyone could do in a park. Miles and gain are the listed route. */
export interface Excursion {
  slug: string;
  name: string;
  place: string;
  /** An id from content/excursion-types.json. */
  type: string;
  /** Hikes only. */
  style?: 'day-hike' | 'overnight' | 'multi-day' | 'scramble' | 'summit';
  /** Always set for hikes. */
  miles?: number;
  gainFt?: number;
  estHours?: number;
  permit?: string;
  bestSeason?: ('winter' | 'spring' | 'summer' | 'fall')[];
  alltrails?: string;
  guide?: string;
  booking?: string;
}

/*
 * One person's history, as GET /api/users/{handle} returns it (api/src/Api/Models/Profile.cs).
 * content/profile.json is a saved copy.
 */

export interface Visit {
  place: string;
  /** Place in line within its country. Parks can be tied. */
  rank: number;
  years: number[];
  notes?: string;
  coverPhotoId?: string;
}

/** One time a person did an excursion. */
export interface Outing {
  id: string;
  excursion: string;
  year: number;
  date?: string;
  partial: boolean;
  /** What the person did, when it differs from the listed route. */
  miles?: number;
  gainFt?: number;
  rating?: number;
  notes?: string;
  coverPhotoId?: string;
}

export interface ProfilePhoto {
  id: string;
  place?: string;
  /** Not set when the photo is just of the park. */
  outing?: string;
  /** Local time where it was taken. */
  takenAt?: string;
  caption?: string;
  width: number;
  height: number;
}

export interface Profile {
  handle: string;
  displayName: string;
  /** Photos are at this address plus "<id>-<480, 1024 or 1600>.webp". */
  photoBaseUrl: string;
  visits: Visit[];
  outings: Outing[];
  /** In the order each park shows them. */
  photos: ProfilePhoto[];
}

/** A place as one person sees it: shared facts plus their history there. */
export interface Place extends CatalogPlace {
  visited: boolean;
  rank?: number;
  yearsVisited: number[];
  /** The first is the cover. */
  photos: ProfilePhoto[];
  notes: string;
}

/** An excursion one person has done, with all their outings on it. */
export interface DoneExcursion extends Excursion {
  /** The years they did it, oldest first. */
  completed: number[];
  /** The first is the cover of the latest outing that has one. */
  photos: ProfilePhoto[];
  notes: string;
}

/** A hike one person has done, with their numbers where they differ from the listed route. */
export interface Hike extends DoneExcursion {
  miles: number;
  /** Never finished, on any outing. */
  partial: boolean;
  myRating?: number;
  /** Miles over every outing they finished. */
  totalMiles: number;
  effort: number | null;
  effortBand: EffortBand | null;
}

const coverFirst = (photos: ProfilePhoto[], cover: string | undefined) =>
  [...photos].sort((a, b) => Number(b.id === cover) - Number(a.id === cover));

export function placesFor(catalog: CatalogPlace[], profile: Profile): Place[] {
  const visits = new Map(profile.visits.map((v) => [v.place, v]));
  return catalog.map((place) => {
    const v = visits.get(place.slug);
    return {
      ...place,
      visited: v !== undefined,
      rank: v?.rank,
      yearsVisited: v?.years ?? [],
      photos: coverFirst(profile.photos.filter((p) => p.place === place.slug), v?.coverPhotoId),
      notes: v?.notes ?? '',
    };
  });
}

/** Groups a person's outings by excursion, newest outing first. */
function groupOutings(excursions: Excursion[], profile: Profile): [Excursion, Outing[]][] {
  return excursions
    .map((e): [Excursion, Outing[]] => [e, profile.outings.filter((o) => o.excursion === e.slug).sort((a, b) => b.year - a.year)])
    .filter(([, outings]) => outings.length > 0);
}

/** Oldest first after the cover. Photos with no time keep their order. */
const photosOf = (outing: Outing, profile: Profile) =>
  coverFirst(
    profile.photos.filter((p) => p.outing === outing.id).sort((a, b) => (a.takenAt ?? '').localeCompare(b.takenAt ?? '')),
    outing.coverPhotoId,
  );

const done = (excursion: Excursion, outings: Outing[], profile: Profile): DoneExcursion => ({
  ...excursion,
  completed: [...new Set(outings.map((o) => o.year))].reverse(),
  photos: outings.flatMap((o) => photosOf(o, profile)),
  notes: outings.flatMap((o) => o.notes ?? []).join('\n\n'),
});

export function hikesFor(excursions: Excursion[], profile: Profile): Hike[] {
  return groupOutings(excursions.filter((e) => e.type === 'hike'), profile).map(([excursion, outings]) => {
    const finished = outings.filter((o) => !o.partial);
    const milesOf = (o: Outing) => o.miles ?? excursion.miles!;
    // The latest finished outing speaks for the hike.
    const main = finished[0] ?? outings[0];
    // Miles and gain go together: someone who walked 3 miles of a 30-mile trail
    // didn't climb the whole trail's gain, so an unknown gain stays unknown.
    const { gainFt } = main.miles === undefined ? excursion : main;
    const effort = effortScore(milesOf(main), gainFt);
    return {
      ...done(excursion, outings, profile),
      miles: milesOf(main),
      gainFt,
      partial: finished.length === 0,
      myRating: outings.find((o) => o.rating)?.rating,
      totalMiles: finished.reduce((sum, o) => sum + milesOf(o), 0),
      effort,
      effortBand: effortBand(effort),
    };
  });
}

/** Everything else: tours, viewpoints, rafting and so on. */
export function otherExcursionsFor(excursions: Excursion[], profile: Profile): DoneExcursion[] {
  return groupOutings(excursions.filter((e) => e.type !== 'hike'), profile).map(([e, outings]) => done(e, outings, profile));
}
