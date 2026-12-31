import { fetchNewer } from './fetchNewer';
import type { Excursion } from './profile';
import { distance, elevation, readNumber, type Units } from './units';
import { isWebAddress, webAddress } from './webAddress';

/** What can be edited on a hike or anything else that's listed. */
export type ExcursionContent = Omit<Excursion, 'slug' | 'place'>;

/** By slug, which is the park's plus "--" and a name. */
export type Excursions = Record<string, ExcursionContent>;

export type HikeStyle = NonNullable<Excursion['style']>;
export type RouteType = NonNullable<Excursion['route']>;
export type Season = NonNullable<Excursion['bestSeason']>[number];

export const hikeStyles: Record<HikeStyle, string> = {
  'day-hike': 'Day hike',
  overnight: 'Overnight',
  'multi-day': 'Multi-day',
  scramble: 'Scramble',
  summit: 'Summit',
};

export const routeTypes: Record<RouteType, string> = {
  'out-and-back': 'Out and back',
  loop: 'Loop',
  lollipop: 'Lollipop',
  'point-to-point': 'Point to point',
};

/** In the order they're stored. */
export const seasons: Season[] = ['winter', 'spring', 'summer', 'fall'];

export const listExcursions = (excursions: Excursions): Excursion[] =>
  Object.entries(excursions).map(([slug, e]) => ({ slug, place: slug.split('--')[0], ...e }));

/** Always with its parts in the same order, and without empty ones. */
export function tidyExcursion(e: ExcursionContent): ExcursionContent {
  const alltrails = webAddress(e.alltrails ?? '');
  const guide = webAddress(e.guide ?? '');
  return {
    name: e.name.trim(),
    type: e.type,
    ...(e.type === 'hike' && e.style && { style: e.style }),
    ...(e.route && { route: e.route }),
    ...(e.miles !== undefined && { miles: e.miles }),
    ...(e.gainFt !== undefined && { gainFt: e.gainFt }),
    ...(e.estHours !== undefined && { estHours: e.estHours }),
    ...(e.permit?.trim() && { permit: e.permit.trim() }),
    ...(e.bestSeason?.length && { bestSeason: seasons.filter((s) => e.bestSeason!.includes(s)) }),
    // Without what AllTrails adds to follow who shared it.
    ...(alltrails && { alltrails: alltrails.split(/[?#]/)[0] }),
    ...(guide && { guide }),
  };
}

/** What is wrong with a tidied one, or null. The API checks the same things (api/src/Api/Models/Excursion.cs). */
export function excursionProblem({ name, type, style, miles, gainFt, estHours, alltrails, guide }: ExcursionContent): string | null {
  if (!name) return 'Give it a name.';
  if (!type) return 'Choose what kind of activity it is.';
  if (type === 'hike' && !style) return 'Choose what kind of hike it is.';
  if (type === 'hike' && miles === undefined) return 'Add the distance.';
  if (miles !== undefined && !(miles > 0 && miles <= 10_000)) return 'Check the distance.';
  if (gainFt !== undefined && !(gainFt >= 0 && gainFt <= 1_000_000)) return 'Check the climb.';
  if (estHours !== undefined && !(estHours > 0 && estHours <= 1000)) return 'Check the hours.';
  if (alltrails && !(isWebAddress(alltrails) && /^(www\.)?alltrails\.com$/.test(new URL(alltrails).hostname))) return "That isn't an AllTrails link.";
  if (guide && !isWebAddress(guide)) return "The guide's link isn't a web address.";
  return null;
}

/** What the fields of its form say. */
export interface ExcursionForm {
  name: string;
  type: string;
  style: HikeStyle;
  route: RouteType | '';
  /** In the units of the country. */
  distance: string;
  climb: string;
  hours: string;
  permit: string;
  seasons: Season[];
  alltrails: string;
  guide: string;
}

export const excursionForm = (e: ExcursionContent | null, units: Units): ExcursionForm => ({
  name: e?.name ?? '',
  type: e?.type ?? 'hike',
  style: e?.style ?? 'day-hike',
  route: e?.route ?? '',
  distance: e?.miles === undefined ? '' : String(distance.value(e.miles, units)),
  climb: e?.gainFt === undefined ? '' : elevation.value(e.gainFt, units),
  hours: e?.estHours === undefined ? '' : String(e.estHours),
  permit: e?.permit ?? '',
  seasons: e?.bestSeason ?? [],
  alltrails: e?.alltrails ?? '',
  guide: e?.guide ?? '',
});

/**
 * What the form says, tidied. Numbers it couldn't read are NaN, which excursionProblem explains.
 * @param saved the one being edited. A number that wasn't touched stays exactly as it was, without rounding.
 */
export function readExcursion(form: ExcursionForm, units: Units, saved: ExcursionContent | null): ExcursionContent {
  const untouched = excursionForm(saved, units);
  const read = (field: 'distance' | 'climb' | 'hours', before: number | undefined, convert: (n: number) => number = (n) => n) =>
    form[field] === untouched[field] ? before : form[field].trim() ? convert(readNumber(form[field])) : undefined;
  return tidyExcursion({
    name: form.name,
    type: form.type,
    style: form.style,
    route: form.route || undefined,
    miles: read('distance', saved?.miles, (n) => distance.toMiles(n, units)),
    gainFt: read('climb', saved?.gainFt, (n) => elevation.toFeet(n, units)),
    estHours: read('hours', saved?.estHours),
    permit: form.permit,
    bestSeason: form.seasons,
    alltrails: form.alltrails,
    guide: form.guide,
  });
}

/** The excursions if they're newer than `saved`, or null. An empty list means storage isn't set up yet. */
export const fetchNewerExcursions = (saved: Excursions, init?: RequestInit): Promise<Excursions | null> =>
  fetchNewer(
    '/api/excursions',
    saved,
    (all) => Object.keys(all).length > 0 && Object.values(all).every((e) => typeof e?.name === 'string'),
    (all) => Object.keys(all).sort().map((slug) => [slug, tidyExcursion(all[slug])]),
    init,
  );

/** With one added, changed, or removed (null). */
export function withExcursion(excursions: Excursions, slug: string, content: ExcursionContent | null): Excursions {
  const { [slug]: _, ...others } = excursions;
  return content ? { ...others, [slug]: content } : others;
}
