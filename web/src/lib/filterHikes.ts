import type { EffortBand, Hike } from '../data/content';
import type { RouteType } from './excursions';

export type HikeSort = 'effort' | 'miles' | 'gain' | 'name' | 'rating';

export interface HikeFilters {
  query: string;
  place: string;
  effort: EffortBand | '';
  route: RouteType | '';
  /** From '1' to '12'. */
  month: string;
  sort: HikeSort;
  view: 'cards' | 'table';
}

export const defaultHikeFilters: HikeFilters = { query: '', place: '', effort: '', route: '', month: '', sort: 'effort', view: 'cards' };

const desc = (a: number | undefined | null, b: number | undefined | null) => (b ?? -1) - (a ?? -1);

const sorters: Record<HikeSort, (a: Hike, b: Hike) => number> = {
  effort: (a, b) => desc(a.effort, b.effort),
  miles: (a, b) => b.miles - a.miles,
  gain: (a, b) => desc(a.gainFt, b.gainFt),
  rating: (a, b) => desc(a.myRating, b.myRating),
  name: () => 0,
};

/** placeName lets the search match park names as well as hike names. */
export function filterHikes(hikes: Hike[], f: HikeFilters, placeName: (slug: string) => string = (s) => s): Hike[] {
  const q = f.query.trim().toLowerCase();
  return hikes
    .filter(
      (h) =>
        (!q || h.name.toLowerCase().includes(q) || placeName(h.place).toLowerCase().includes(q)) &&
        (!f.place || h.place === f.place) &&
        (!f.effort || h.effortBand === f.effort) &&
        (!f.route || h.route === f.route) &&
        // Hikes with no months listed are fine any time of year.
        (!f.month || !h.bestMonths || h.bestMonths.includes(Number(f.month))),
    )
    .sort((a, b) => sorters[f.sort](a, b) || a.name.localeCompare(b.name));
}

const keys = { query: 'q', place: 'park', effort: 'effort', route: 'route', month: 'month', sort: 'sort', view: 'view' } as const;

export function hikeFiltersFromParams(params: URLSearchParams): HikeFilters {
  const f = { ...defaultHikeFilters };
  for (const [field, key] of Object.entries(keys) as [keyof HikeFilters, string][]) {
    const v = params.get(key);
    if (v !== null) (f as Record<string, string>)[field] = v;
  }
  if (!(f.sort in sorters)) f.sort = 'effort';
  if (!/^([1-9]|1[0-2])$/.test(f.month)) f.month = '';
  if (f.view !== 'table') f.view = 'cards';
  return f;
}

export function hikeFiltersToParams(f: HikeFilters): URLSearchParams {
  const params = new URLSearchParams();
  for (const [field, key] of Object.entries(keys) as [keyof HikeFilters, string][]) {
    if (f[field] !== defaultHikeFilters[field]) params.set(key, f[field]);
  }
  return params;
}
