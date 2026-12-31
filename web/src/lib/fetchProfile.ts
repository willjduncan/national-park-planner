import { fetchNewer } from './fetchNewer';
import type { Profile } from './profile';

/** The profile if it's newer than `saved`, or null. */
export const fetchNewerProfile = (saved: Profile, signal?: AbortSignal): Promise<Profile | null> =>
  fetchNewer(`/api/users/${saved.handle}`, saved, (p) => [p.visits, p.outings, p.photos].every(Array.isArray), (p) => p, { signal });
