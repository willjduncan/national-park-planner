import type { Excursion, ExcursionType, Place } from './profile';
import { whereabouts } from './excursions';

export type VisitStatus = 'all' | 'visited' | 'not-visited';
export type PlaceSort = 'rank' | 'name' | 'established' | 'size';

/** The parks, what's outside them, or both. */
export type Show = 'parks' | 'beyond' | 'all';

export interface PlaceFilters {
  show: Show;
  query: string;
  status: VisitStatus;
  region: string;
  /** An id from content/excursion-types.json. */
  activity: string;
  sort: PlaceSort;
}

export const defaultFilters: PlaceFilters = { show: 'parks', query: '', status: 'all', region: '', activity: '', sort: 'rank' };

const byName = (a: Place, b: Place) => a.name.localeCompare(b.name);

const sorters: Record<PlaceSort, (a: Place, b: Place) => number> = {
  // Ranked places first, best rank on top; unranked ones follow alphabetically.
  rank: (a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || byName(a, b),
  name: byName,
  established: (a, b) => (a.established ?? Infinity) - (b.established ?? Infinity) || byName(a, b),
  size: (a, b) => (b.acres ?? 0) - (a.acres ?? 0) || byName(a, b),
};

/** @param activitiesAt the kinds of activity listed in a park, done or not */
export function filterPlaces(places: Place[], f: PlaceFilters, activitiesAt: (slug: string) => string[]): Place[] {
  const q = f.query.trim().toLowerCase();
  return places
    .filter((p) => {
      if (f.status === 'visited' && !p.visited) return false;
      if (f.status === 'not-visited' && p.visited) return false;
      if (f.region && !p.regions.includes(f.region)) return false;
      if (f.activity && !activitiesAt(p.slug).includes(f.activity)) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.regions.some((s) => s.toLowerCase().includes(q)))
        return false;
      return true;
    })
    .sort(sorters[f.sort]);
}

/** The same search, status, region and activity for what's outside the parks. Crossing into a region counts as being in it. */
export function filterBeyond<T extends Excursion & { done: boolean }>(excursions: T[], f: PlaceFilters): T[] {
  const q = f.query.trim().toLowerCase();
  return excursions
    .filter(
      (e) =>
        (f.status === 'all' || e.done === (f.status === 'visited')) &&
        (!f.region || e.regions?.includes(f.region)) &&
        (!f.activity || e.type === f.activity) &&
        (!q || `${e.name}|${whereabouts(e)}`.toLowerCase().includes(q)),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The regions to choose from: every one that something is in, and the chosen one, so that it can be seen and cleared. */
export function regionOptions(items: { regions?: string[] }[], chosen: string): string[] {
  const regions = new Set(items.flatMap((i) => i.regions ?? []));
  if (chosen) regions.add(chosen);
  return [...regions].sort((a, b) => a.localeCompare(b));
}

/** The activities to choose from, in their usual order: every one that's listed somewhere, and the chosen one. */
export const activityOptions = (types: ExcursionType[], listed: string[], chosen: string): ExcursionType[] =>
  types.filter(({ id }) => id === chosen || listed.includes(id));

export function filtersFromParams(params: URLSearchParams): PlaceFilters {
  const status = params.get('status');
  const sort = params.get('sort');
  const show = params.get('show');
  return {
    show: show === 'beyond' || show === 'all' ? show : 'parks',
    query: params.get('q') ?? '',
    status: status === 'visited' || status === 'not-visited' ? status : 'all',
    // `state` is the old name, kept so existing links still work.
    region: params.get('region') ?? params.get('state') ?? '',
    activity: params.get('activity') ?? '',
    sort: sort === 'name' || sort === 'established' || sort === 'size' ? sort : 'rank',
  };
}

export function filtersToParams(f: PlaceFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (f.show !== 'parks') params.set('show', f.show);
  if (f.query) params.set('q', f.query);
  if (f.status !== 'all') params.set('status', f.status);
  if (f.region) params.set('region', f.region);
  if (f.activity) params.set('activity', f.activity);
  if (f.sort !== 'rank') params.set('sort', f.sort);
  return params;
}
