/**
 * Saves the owner's profile from the API to content/profile.json, which is built into the site
 * so that pages open instantly and work when the API is down.
 *
 *   npm run profile:snapshot                                  # from the live site
 *   npm run profile:snapshot -- --api http://localhost:7071   # from `npm run api`
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { loadOwner } from './lib/owner';
import { PublicProfileSchema } from './lib/schema';

const { values } = parseArgs({ options: { api: { type: 'string', default: 'https://kind-plant-07baa9610.5.azurestaticapps.net' } } });
const res = await fetch(new URL(`/api/users/${loadOwner().handle}`, values.api));
if (!res.ok) throw new Error(`${values.api} answered ${res.status}`);
const profile: unknown = await res.json();
const { visits, outings, photos } = PublicProfileSchema.parse(profile);
writeFileSync(join(import.meta.dirname, '../content/profile.json'), `${JSON.stringify(profile, null, 1)}\n`);
console.log(`✔ Saved ${visits.length} visits, ${outings.length} outings and ${photos.length} photos`);
