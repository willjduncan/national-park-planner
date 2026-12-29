import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadAccount, saveOuting, withOuting, withVisit } from './account';
import type { OutingContent } from './outings';
import type { Profile } from './profile';

const profile: Profile = {
  handle: 'owner',
  displayName: 'Owner',
  photoBaseUrl: 'https://p/',
  visits: [{ place: 'zion', rank: 1, years: [2021], notes: 'Old' }, { place: 'arches', rank: 2, years: [2021] }],
  outings: [
    { id: 'o1', excursion: 'zion--narrows', year: 2021, partial: false },
    { id: 'o2', excursion: 'zion--narrows', year: 2026, partial: false, rating: 3 },
  ],
  photos: [],
};
const signedIn = { clientPrincipal: { userDetails: 'owner-gh' } };

/** Answers each path with [status, body]. A string body isn't JSON. */
function answer(paths: Record<string, [number, unknown]>) {
  vi.stubGlobal('fetch', vi.fn(async (path: string) => {
    if (!paths[path]) throw new TypeError('offline');
    const [status, body] = paths[path];
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  }));
}
afterEach(() => vi.unstubAllGlobals());

describe('loadAccount', () => {
  it('asks for nothing private when signed out', async () => {
    answer({ '/.auth/me': [200, { clientPrincipal: null }] });
    expect(await loadAccount()).toEqual({ status: 'signed-out' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('is signed out where there is no sign-in service', async () => {
    answer({ '/.auth/me': [200, '<!doctype html>'] });
    expect(await loadAccount()).toEqual({ status: 'signed-out' });
  });

  it.each([
    [[200, profile], { status: 'linked', name: 'owner-gh', profile }],
    [[403, { error: 'no', provider: 'github', id: '123' }], { status: 'unlinked', name: 'owner-gh', id: '123' }],
    [[401, ''], { status: 'signed-out' }],
    [[503, { error: 'down' }], { status: 'unavailable', name: 'owner-gh' }],
  ] as [[number, unknown], unknown][])('reads %j from the API', async (me, expected) => {
    answer({ '/.auth/me': [200, signedIn], '/api/me': me });
    expect(await loadAccount()).toEqual(expected);
  });
});

describe('saving', () => {
  const before: OutingContent = { excursion: 'zion--narrows', year: 2021, partial: false };
  const after: OutingContent = { ...before, rating: 5 };

  it('sends the edit with what it replaces', async () => {
    answer({ '/api/me/outings/o1': [200, { current: after }] });
    expect(await saveOuting('o1', before, after)).toEqual({ status: 'saved', current: after });
    const [, init] = vi.mocked(fetch).mock.calls[0];
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(init!.body as string)).toEqual({ before, after });
  });

  it.each([
    // The API leaves out empty fields, so one that was deleted has no "current".
    [200, {}, { status: 'saved', current: null }],
    [409, { error: 'changed' }, { status: 'conflict', current: null }],
    [409, { error: 'changed', current: after }, { status: 'conflict', current: after }],
    // Static Web Apps answers this one itself, without JSON.
    [401, '<html>', { status: 'signed-out' }],
    [400, { error: 'Too long.' }, { status: 'failed', message: 'Too long.' }],
  ])('explains a %i', async (status, body, expected) => {
    answer({ '/api/me/outings/o1': [status, body] });
    expect(await saveOuting('o1', before, null)).toEqual(expected);
  });

  it('says when it is offline', async () => {
    answer({});
    expect(await saveOuting('o1', before, null)).toMatchObject({ status: 'failed' });
  });
});

describe('the profile after an edit', () => {
  const countryOf = (place: string) => (place.startsWith('nz-') ? 'NZ' : 'US');
  const visit = (p: Profile, place: string) => p.visits.find((v) => v.place === place);
  const log = (excursion: string, year: number) => withOuting(profile, 'new', { excursion, year, partial: false }, countryOf);

  it('has a new outing, and its year on the park', () => {
    const next = log('zion--narrows', 2020);
    expect(next.outings).toHaveLength(3);
    expect(visit(next, 'zion')).toEqual({ place: 'zion', rank: 1, years: [2020, 2021], notes: 'Old' });
    expect(log('zion--narrows', 2021).visits).toBe(profile.visits);
  });

  it('ranks a new park last in its country', () => {
    expect(visit(log('olympic--hoh', 2026), 'olympic')).toMatchObject({ rank: 3, years: [2026] });
    expect(visit(log('nz-tongariro--crossing', 2026), 'nz-tongariro')).toMatchObject({ rank: 1 });
  });

  it('keeps the cover photo, and the other outings, when one is edited', () => {
    const covered = { ...profile, outings: [{ ...profile.outings[0], coverPhotoId: 'p1', notes: 'Old' }, profile.outings[1]] };
    const next = withOuting(covered, 'o1', { excursion: 'zion--narrows', year: 2021, partial: true }, countryOf);
    expect(next.outings.find((o) => o.id === 'o1')).toEqual({ id: 'o1', excursion: 'zion--narrows', year: 2021, partial: true, coverPhotoId: 'p1' });
    expect(next.outings).toContain(profile.outings[1]);
  });

  it('keeps the park when an outing is deleted', () => {
    const next = withOuting(profile, 'o1', null, countryOf);
    expect(next.outings).toEqual([profile.outings[1]]);
    expect(next.visits).toBe(profile.visits);
  });

  it('can have a visit changed or deleted', () => {
    expect(visit(withVisit(profile, 'zion', { years: [2009] }, countryOf), 'zion')).toEqual({ place: 'zion', rank: 1, years: [2009] });
    expect(visit(withVisit(profile, 'zion', null, countryOf), 'zion')).toBeUndefined();
  });
});
