/** Reads and edits content/owner.json, the site owner's own history. */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { countryOf, ProfileSchema, PublicProfileSchema, type OwnerProfile } from './schema';

const ownerFile = join(import.meta.dirname, '../../content/owner.json');
const profileFile = join(import.meta.dirname, '../../content/profile.json');

export function loadOwner(): OwnerProfile {
  return ProfileSchema.parse(JSON.parse(readFileSync(ownerFile, 'utf8')));
}

export function saveOwner(owner: OwnerProfile): void {
  writeFileSync(ownerFile, `${JSON.stringify(ProfileSchema.parse(owner), null, 2)}\n`);
}

/** The parks visited when the site was last backed up. */
export const publishedVisits = (): Set<string> =>
  new Set(PublicProfileSchema.parse(JSON.parse(readFileSync(profileFile, 'utf8'))).visits.map((v) => v.place));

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

/** Logs one time doing an excursion. Returns false, changing nothing, if that year is already logged. */
export function logOuting(
  owner: OwnerProfile,
  excursion: string,
  year: number,
  details: Partial<Omit<OwnerProfile['outings'][number], 'excursion' | 'year' | 'photos'>> = {},
): boolean {
  if (owner.outings.some((o) => o.excursion === excursion && o.year === year)) return false;
  owner.outings.push({ excursion, year, ...details, photos: [] });
  owner.outings.sort((a, b) => a.excursion.localeCompare(b.excursion) || a.year - b.year);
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
