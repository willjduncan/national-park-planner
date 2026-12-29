import { isPastYear } from './outings';
import type { Visit } from './profile';

/** What can be edited on a visit. */
export type VisitContent = Pick<Visit, 'years' | 'notes'>;

export const tidyVisit = ({ years, notes }: VisitContent): VisitContent => ({
  years: [...new Set(years)].sort((a, b) => a - b),
  ...(notes?.trim() && { notes: notes.trim() }),
});

/** "2021, 2026" -> [2021, 2026]. Anything that isn't a number is NaN, which visitProblem explains. */
export const readYears = (typed: string) => typed.split(/[\s,;]+/).filter(Boolean).map(Number);

/** What is wrong with a tidied visit, or null. The API checks the same things (api/src/Api/Models/Edits.cs). */
export const visitProblem = ({ years }: VisitContent, today: string): string | null =>
  years.every((y) => isPastYear(y, today)) ? null : 'Write the years like this: 2021, 2026';
