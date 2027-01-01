import { placeOf } from './countries';
import { fetchNewer } from './fetchNewer';
import { sortMonths } from './months';
import type { Excursion } from './profile';
import { distance, elevation, readNumber, type Units } from './units';
import { isWebAddress, webAddress } from './webAddress';

/** What can be edited on a hike or anything else that's listed. */
export type ExcursionContent = Omit<Excursion, 'slug' | 'place'>;

/** By slug, which is the park's, or the country's outside the parks, plus "--" and a name. */
export type Excursions = Record<string, ExcursionContent>;

export type HikeStyle = NonNullable<Excursion['style']>;
export type RouteType = NonNullable<Excursion['route']>;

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

/** Longer hikes are measured in days and the rest in hours. A tour or a paddling trip could be either. */
export function timeIn({ type, style }: { type: string; style?: HikeStyle }) {
  const long = style === 'overnight' || style === 'multi-day';
  return { hours: type !== 'hike' || !long, days: type !== 'hike' || long };
}

/** "3-4" -> "3 to 4 days" */
export const formatDays = (days: string) => (days === '1' ? '1 day' : `${days.replace('-', ' to ')} days`);

/** "3 to 4 days" -> "3-4" */
const readDays = (typed: string) => typed.trim().toLowerCase().replace(/\s*days?$/, '').replace(/\s*(?:-|–|\bto\b)\s*/, '-');

function isDays(days: string) {
  const [, from, to] = /^([1-9]\d?)(?:-([1-9]\d?))?$/.exec(days) ?? [];
  return from !== undefined && (to === undefined || Number(from) < Number(to));
}

export const listExcursions = (excursions: Excursions): Excursion[] =>
  Object.entries(excursions).map(([slug, e]) => ({ slug, place: placeOf(slug), ...e }));

/** "Marlborough Sounds, Marlborough", or "Utah and Arizona" when there's no name for where it is. */
export const whereabouts = ({ area, regions = [] }: Pick<Excursion, 'area' | 'regions'>) =>
  [area, regions.join(' and ')].filter(Boolean).join(', ');

/** "36.98, -110.1", as map apps copy it. Undefined when it's anything else. */
export function readLocation(typed: string): Excursion['location'] {
  const [, lat, lng] = /^\(?\s*([-−]?\d+(?:\.\d+)?)\s*,\s*([-−]?\d+(?:\.\d+)?)\s*\)?$/.exec(typed.trim()) ?? [];
  return lat && lng ? { lat: degrees(lat), lng: degrees(lng) } : undefined;
}

/** To about a meter. */
const degrees = (n: number | string) => Math.round(Number(String(n).replace('−', '-')) * 1e5) / 1e5;

export const formatLocation = ({ lat, lng }: NonNullable<Excursion['location']>) => `${degrees(lat)}, ${degrees(lng)}`;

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
    ...(e.days && { days: e.days }),
    ...(e.permit?.trim() && { permit: e.permit.trim() }),
    ...(e.bestMonths?.length && { bestMonths: sortMonths(e.bestMonths) }),
    // Without what AllTrails adds to follow who shared it.
    ...(alltrails && { alltrails: alltrails.split(/[?#]/)[0] }),
    ...(guide && { guide }),
    ...(e.area?.trim() && { area: e.area.trim() }),
    ...(e.regions?.length && { regions: e.regions }),
    ...(e.location && { location: { lat: e.location.lat, lng: e.location.lng } }),
  };
}

/** What is wrong with a tidied one, or null. The API checks the same things (api/src/Api/Models/Excursion.cs). */
export function excursionProblem({ name, type, style, miles, gainFt, estHours, days, alltrails, guide, location }: ExcursionContent): string | null {
  if (!name) return 'Give it a name.';
  if (!type) return 'Choose what kind of activity it is.';
  if (type === 'hike' && !style) return 'Choose what kind of hike it is.';
  if (type === 'hike' && miles === undefined) return 'Add the distance.';
  if (miles !== undefined && !(miles > 0 && miles <= 10_000)) return 'Check the distance.';
  if (gainFt !== undefined && !(gainFt >= 0 && gainFt <= 1_000_000)) return 'Check the climb.';
  if (estHours !== undefined && !(estHours > 0 && estHours <= 1000)) return 'Check the hours.';
  if (days !== undefined && !isDays(days)) return 'Write the days as a number or a range, such as 4 or 3-4.';
  if (alltrails && !(isWebAddress(alltrails) && /^(www\.)?alltrails\.com$/.test(new URL(alltrails).hostname))) return "That isn't an AllTrails link.";
  if (guide && !isWebAddress(guide)) return "The guide's link isn't a web address.";
  if (location && !(Math.abs(location.lat) <= 90 && Math.abs(location.lng) <= 180)) return 'Check the coordinates. They look like 36.98, -110.1.';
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
  days: string;
  permit: string;
  months: number[];
  alltrails: string;
  guide: string;
  area: string;
  regions: string[];
  /** Coordinates. */
  location: string;
}

export const excursionForm = (e: ExcursionContent | null, units: Units): ExcursionForm => ({
  name: e?.name ?? '',
  type: e?.type ?? 'hike',
  style: e?.style ?? 'day-hike',
  route: e?.route ?? '',
  distance: e?.miles === undefined ? '' : String(distance.value(e.miles, units)),
  climb: e?.gainFt === undefined ? '' : elevation.value(e.gainFt, units),
  hours: e?.estHours === undefined ? '' : String(e.estHours),
  days: e?.days ?? '',
  permit: e?.permit ?? '',
  months: e?.bestMonths ?? [],
  alltrails: e?.alltrails ?? '',
  guide: e?.guide ?? '',
  area: e?.area ?? '',
  regions: e?.regions ?? [],
  location: e?.location ? formatLocation(e.location) : '',
});

/**
 * What the form says, tidied. Numbers it couldn't read are NaN, which excursionProblem explains.
 * @param saved the one being edited. A number that wasn't touched stays exactly as it was, without rounding.
 */
export function readExcursion(form: ExcursionForm, units: Units, saved: ExcursionContent | null): ExcursionContent {
  const untouched = excursionForm(saved, units);
  const read = (field: 'distance' | 'climb' | 'hours', before: number | undefined, convert: (n: number) => number = (n) => n) =>
    form[field] === untouched[field] ? before : form[field].trim() ? convert(readNumber(form[field])) : undefined;
  const time = timeIn(form);
  return tidyExcursion({
    name: form.name,
    type: form.type,
    style: form.style,
    route: form.route || undefined,
    miles: read('distance', saved?.miles, (n) => distance.toMiles(n, units)),
    gainFt: read('climb', saved?.gainFt, (n) => elevation.toFeet(n, units)),
    // Not what was typed before the kind of hike changed.
    estHours: time.hours ? read('hours', saved?.estHours) : undefined,
    days: time.days ? readDays(form.days) : undefined,
    permit: form.permit,
    bestMonths: form.months,
    alltrails: form.alltrails,
    guide: form.guide,
    area: form.area,
    regions: form.regions,
    location: form.location.trim() ? (readLocation(form.location) ?? { lat: NaN, lng: NaN }) : undefined,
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
