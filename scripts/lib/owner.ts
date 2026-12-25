/** Reads and edits content/owner.json, the site owner's own history. */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { countryOf, ProfileSchema, type OwnerProfile } from './schema';

const ownerFile = join(import.meta.dirname, '../../content/owner.json');

export function loadOwner(): OwnerProfile {
  return ProfileSchema.parse(JSON.parse(readFileSync(ownerFile, 'utf8')));
}

export function saveOwner(owner: OwnerProfile): void {
  writeFileSync(ownerFile, `${JSON.stringify(ProfileSchema.parse(owner), null, 2)}\n`);
}

const withYear = (years: number[], year: number) => [...new Set([...years, year])].sort((a, b) => a - b);

/** Adds the year to a visit. A first visit is ranked last in its country. */
export function recordVisit(owner: OwnerProfile, place: string, year: number): { first: boolean; rank: number } {
  const visit = owner.visits.find((v) => v.place === place);
  if (visit) {
    visit.years = withYear(visit.years, year);
    return { first: false, rank: visit.rank };
  }
  const rank = Math.max(0, ...owner.visits.filter((v) => countryOf(v.place) === countryOf(place)).map((v) => v.rank)) + 1;
  owner.visits.push({ place, rank, years: [year], photos: [] });
  return { first: true, rank };
}

/** Logs a trail, or adds the year if it is already logged. Details only apply to a new log. */
export function logHike(
  owner: OwnerProfile,
  trail: string,
  year: number,
  details: Partial<Omit<OwnerProfile['hikes'][number], 'trail' | 'years' | 'photos'>> = {},
): boolean {
  const log = owner.hikes.find((h) => h.trail === trail);
  if (log) {
    log.years = withYear(log.years, year);
    return false;
  }
  owner.hikes.push({ trail, years: [year], ...details, photos: [] });
  owner.hikes.sort((a, b) => a.trail.localeCompare(b.trail));
  return true;
}

/** "Devil's Garden" -> "devils-garden", "Pīpīwai" -> "pipiwai" */
export function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’‘ʻ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
