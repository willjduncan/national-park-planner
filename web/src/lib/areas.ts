import { excursionPath, type Excursion } from './profile';
import { slugify } from './slugify';

/** The address of an area outside the parks, as in "us--colorado-springs". Different spellings of its accents and capitals share one. */
export function areaSlug({ place, area }: Pick<Excursion, 'place' | 'area'>): string | undefined {
  const name = slugify(area ?? '');
  return name ? `${place}--${name}` : undefined;
}

export const areaPath = (slug: string) => `/areas/${slug}`;

/** One trip, or the trips that share an area, as one row on the list and one pin on the map. */
export interface Stop<T> {
  /** The page it opens. */
  path: string;
  name: string;
  trips: T[];
  location: Excursion['location'];
}

/** Puts trips in the same area together, by name. One that's alone in its area stays as it is. */
export function groupByArea<T extends Excursion>(trips: T[]): Stop<T>[] {
  const groups = new Map<string, T[]>();
  for (const e of trips) {
    const key = areaSlug(e) ?? e.slug;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  return [...groups]
    .map(([slug, [first, ...others]]) =>
      others.length
        ? { path: areaPath(slug), name: first.area!, trips: [first, ...others], location: middleOf([first, ...others]) }
        : { path: excursionPath(first), name: first.name, trips: [first], location: first.location },
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

function middleOf(trips: Excursion[]): Excursion['location'] {
  const at = trips.flatMap((e) => e.location ?? []);
  const mean = (of: number[]) => of.reduce((sum, n) => sum + n, 0) / of.length;
  return at.length ? { lat: mean(at.map((l) => l.lat)), lng: mean(at.map((l) => l.lng)) } : undefined;
}
