/** Reads and edits content/owner.json, the site owner's own history. */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ProfileSchema, PublicProfileSchema, type OwnerProfile } from './schema';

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
