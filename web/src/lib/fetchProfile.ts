import type { Profile } from './profile';

/**
 * Asks the API for the current profile. Returns null when it's the same as the saved one,
 * and when it can't be loaded, because the saved copy is still good to show.
 */
export async function fetchNewerProfile(saved: Profile, signal?: AbortSignal): Promise<Profile | null> {
  try {
    const res = await fetch(`/api/users/${saved.handle}`, { signal });
    if (!res.ok) return null;
    const current = (await res.json()) as Profile;
    if (![current.visits, current.outings, current.photos].every(Array.isArray)) return null;
    return JSON.stringify(current) === JSON.stringify(saved) ? null : current;
  } catch {
    return null;
  }
}
