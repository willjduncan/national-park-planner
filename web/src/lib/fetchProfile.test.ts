import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchNewerProfile } from './fetchProfile';
import type { Profile } from './profile';

const saved: Profile = { handle: 'owner', displayName: 'Owner', photoBaseUrl: 'https://p/', visits: [], outings: [], photos: [] };
const answer = (body: unknown, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));

afterEach(() => vi.unstubAllGlobals());

describe('fetchNewerProfile', () => {
  it('returns a changed profile', async () => {
    const newer = { ...saved, visits: [{ place: 'zion', rank: 1, years: [2027] }] };
    answer(newer);
    expect(await fetchNewerProfile(saved)).toEqual(newer);
    expect(fetch).toHaveBeenCalledWith('/api/users/owner', { signal: undefined });
  });

  it('returns null when nothing changed', async () => {
    answer(saved);
    expect(await fetchNewerProfile(saved)).toBeNull();
  });

  it('keeps the saved copy when the API is down, wrong or unreachable', async () => {
    answer({ error: 'no' }, 503);
    expect(await fetchNewerProfile(saved)).toBeNull();
    answer({ hello: 'world' });
    expect(await fetchNewerProfile(saved)).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
    expect(await fetchNewerProfile(saved)).toBeNull();
  });
});
