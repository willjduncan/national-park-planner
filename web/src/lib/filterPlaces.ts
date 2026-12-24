import type { Place } from '../data/content';

export type VisitStatus = 'all' | 'visited' | 'not-visited';
export type PlaceSort = 'rank' | 'name' | 'established' | 'size';

export interface PlaceFilters {
  query: string;
  status: VisitStatus;
  region: string;
  sort: PlaceSort;
}

export const defaultFilters: PlaceFilters = { query: '', status: 'all', region: '', sort: 'rank' };

const byName = (a: Place, b: Place) => a.name.localeCompare(b.name);

const sorters: Record<PlaceSort, (a: Place, b: Place) => number> = {
  // Ranked places first, best rank on top; unranked ones follow alphabetically.
  rank: (a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || byName(a, b),
  name: byName,
  established: (a, b) => (a.established ?? Infinity) - (b.established ?? Infinity) || byName(a, b),
  size: (a, b) => (b.acres ?? 0) - (a.acres ?? 0) || byName(a, b),
};

export function filterPlaces(places: Place[], f: PlaceFilters): Place[] {
  const q = f.query.trim().toLowerCase();
  return places
    .filter((p) => {
      if (f.status === 'visited' && !p.visited) return false;
      if (f.status === 'not-visited' && p.visited) return false;
      if (f.region && !p.regions.includes(f.region)) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.regions.some((s) => s.toLowerCase().includes(q)))
        return false;
      return true;
    })
    .sort(sorters[f.sort]);
}

export function filtersFromParams(params: URLSearchParams): PlaceFilters {
  const status = params.get('status');
  const sort = params.get('sort');
  return {
    query: params.get('q') ?? '',
    status: status === 'visited' || status === 'not-visited' ? status : 'all',
    // `state` is the old name, kept so existing links still work.
    region: params.get('region') ?? params.get('state') ?? '',
    sort: sort === 'name' || sort === 'established' || sort === 'size' ? sort : 'rank',
  };
}

export function filtersToParams(f: PlaceFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (f.query) params.set('q', f.query);
  if (f.status !== 'all') params.set('status', f.status);
  if (f.region) params.set('region', f.region);
  if (f.sort !== 'rank') params.set('sort', f.sort);
  return params;
}
