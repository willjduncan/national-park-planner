import type { Excursion, Outing } from './profile';
import { distance, elevation, type Units } from './units';
import { isWebAddress, webAddress } from './webAddress';

/** What can be edited on an outing. Its cover photo is chosen elsewhere. */
export type OutingContent = Omit<Outing, 'id' | 'coverPhotoId'>;

/** What the fields of an outing's form say. */
export interface OutingForm {
  /** Whether they know the date, or only the year. */
  exact: boolean;
  /** Such as "2026-12-29". */
  date: string;
  year: string;
  partial: boolean;
  /** In the units of the country, and only when it differs from the listed route. */
  distance: string;
  climb: string;
  rating?: number;
  notes: string;
  companyName: string;
  companyUrl: string;
}

/** Always with its parts in the same order, and without empty ones. */
export function tidyOuting({ excursion, year, date, partial, miles, gainFt, rating, notes, company }: OutingContent): OutingContent {
  const name = company?.name.trim() ?? '';
  const url = webAddress(company?.url ?? '');
  return {
    excursion,
    year,
    ...(date && { date }),
    partial,
    ...(miles !== undefined && { miles }),
    ...(gainFt !== undefined && { gainFt }),
    ...(rating && { rating }),
    ...(notes?.trim() && { notes: notes.trim() }),
    ...((name || url) && { company: { name, ...(url && { url }) } }),
  };
}

/** @param today the date to suggest for a new outing */
export function outingForm(outing: OutingContent | null, units: Units, today: string): OutingForm {
  return {
    exact: !outing || Boolean(outing.date),
    date: outing ? (outing.date ?? '') : today,
    year: String(outing?.year ?? today.slice(0, 4)),
    partial: outing?.partial ?? false,
    distance: outing?.miles === undefined ? '' : String(distance.value(outing.miles, units)),
    climb: outing?.gainFt === undefined ? '' : elevation.value(outing.gainFt, units),
    rating: outing?.rating,
    notes: outing?.notes ?? '',
    companyName: outing?.company?.name ?? '',
    companyUrl: outing?.company?.url ?? '',
  };
}

/** "1,804" -> 1804. NaN when it isn't a number. */
const readNumber = (typed: string) => Number(typed.trim().replaceAll(',', ''));

/**
 * What the form says, tidied. Numbers it couldn't read are NaN, which outingProblem explains.
 * @param saved the outing being edited. A number that wasn't touched stays exactly as it was, without rounding.
 */
export function readOuting(form: OutingForm, excursion: Pick<Excursion, 'slug'>, units: Units, saved: OutingContent | null): OutingContent {
  const untouched = outingForm(saved, units, '');
  const read = (field: 'distance' | 'climb', before: number | undefined, convert: (n: number) => number) =>
    form[field] === untouched[field] ? before : form[field].trim() ? convert(readNumber(form[field])) : undefined;
  return tidyOuting({
    excursion: excursion.slug,
    year: form.exact ? Number(form.date.slice(0, 4) || NaN) : readNumber(form.year || 'none'),
    date: form.exact ? form.date : undefined,
    partial: form.partial,
    miles: read('distance', saved?.miles, (n) => distance.toMiles(n, units)),
    gainFt: read('climb', saved?.gainFt, (n) => elevation.toFeet(n, units)),
    rating: form.rating,
    notes: form.notes,
    company: { name: form.companyName, url: form.companyUrl },
  });
}

/** What is wrong with a tidied outing, or null. The API checks the same things (api/src/Api/Models/Edits.cs). */
export function outingProblem({ year, date, miles, gainFt, company }: OutingContent, today: string): string | null {
  if (Number.isNaN(year)) return 'When was it?';
  if (!isPastYear(year, today)) return 'Check the year.';
  if (date && date > today) return "That date hasn't happened yet.";
  if (miles !== undefined && !(miles > 0 && miles <= 10_000)) return 'Check the distance.';
  if (gainFt !== undefined && !(gainFt >= 0 && gainFt <= 1_000_000)) return 'Check the climb.';
  if (gainFt !== undefined && miles === undefined) return 'Add the distance that goes with the climb.';
  if (company && !company.name) return "Add the company's name.";
  if (company?.url && !isWebAddress(company.url)) return "The company's link isn't a web address.";
  return null;
}

export const isPastYear = (year: number, today: string) => Number.isInteger(year) && year >= 1900 && year <= Number(today.slice(0, 4));

/** The date here, such as "2026-12-29". */
export function localToday(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });

/** "December 29, 2026", or just the year when that's all they know. */
export const whenDone = (o: Pick<Outing, 'date' | 'year'>) => (o.date ? dateFormat.format(new Date(o.date)) : String(o.year));

export const stars = (rating: number) => '★'.repeat(rating) + '☆'.repeat(5 - rating);
