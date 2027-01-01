import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadAccount, saveOuting, savePlacedTip, saveRanking, uploadPhoto, withCover, withNewPhoto, withOuting, withPhoto, withRanking, withVisit, type SaveResult } from './account';
import type { TipContent } from './tips';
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

  it('sends a whole ranking, and reads the one that was saved meanwhile', async () => {
    answer({ '/api/me/ranking/us': [409, { error: 'changed', current: { places: [['arches', 'zion']] } }] });
    expect(await saveRanking('US', [['zion'], ['arches']], [['arches'], ['zion']])).toEqual({ status: 'conflict', current: [['arches', 'zion']] });
    expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string)).toEqual({ before: { places: [['zion'], ['arches']] }, after: { places: [['arches'], ['zion']] } });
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

  it('has no visit for an outing outside the parks', () => {
    const next = log('us--monument-valley', 2020);
    expect(next.outings).toHaveLength(3);
    expect(next.visits).toBe(profile.visits);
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

  it('has a new ranking, which leaves other countries alone', () => {
    const both = { ...profile, visits: [...profile.visits, { place: 'nz-tongariro', rank: 4, years: [] }] };
    const next = withRanking(both, [['arches'], ['zion']]);
    expect(next.visits.map((v) => [v.place, v.rank])).toEqual([['zion', 2], ['arches', 1], ['nz-tongariro', 4]]);
    expect(visit(next, 'zion')).toMatchObject({ years: [2021], notes: 'Old' });
  });

  it('can have a visit changed or deleted', () => {
    expect(visit(withVisit(profile, 'zion', { years: [2009] }, countryOf), 'zion')).toEqual({ place: 'zion', rank: 1, years: [2009] });
    expect(visit(withVisit(profile, 'zion', null, countryOf), 'zion')).toBeUndefined();
  });
});

describe('photos', () => {
  const photo = (id: string, takenAt?: string, outing?: string) => ({ id, place: 'zion', takenAt, outing, width: 1, height: 1 });
  const covered: Profile = {
    ...profile,
    visits: profile.visits.map((v) => (v.place === 'zion' ? { ...v, coverPhotoId: 'b' } : v)),
    outings: profile.outings.map((o) => (o.id === 'o1' ? { ...o, coverPhotoId: 'b' } : o)),
    photos: [photo('a', '2021-06-01T09:00', 'o1'), photo('b', '2021-06-03T09:00', 'o1'), photo('c')],
  };
  const covers = (p: Profile) => [p.visits[0].coverPhotoId, p.outings[0].coverPhotoId];

  it('sends only what is known about a photo', async () => {
    answer({ '/api/me/photos/p1/file?place=zion&name=IMG+1.jpeg': [200, { current: photo('p1') }] });
    expect(await uploadPhoto('p1', new Blob(['x']), { place: 'zion', outing: undefined, takenAt: undefined, name: 'IMG 1.jpeg' })).toEqual({ status: 'saved', current: photo('p1') });
  });
  it('adds a photo by time, once', () => {
    const added = withNewPhoto(withNewPhoto(covered, photo('n', '2021-06-02')), photo('n', '2021-06-02'));
    expect(added.photos.map((p) => p.id)).toEqual(['a', 'n', 'b', 'c']);
  });
  it('stops a photo from being the cover of what it leaves', () => {
    expect(covers(withPhoto(covered, 'b', { place: 'zion', outing: 'o1' }))).toEqual(['b', 'b']);
    expect(covers(withPhoto(covered, 'b', { place: 'zion', outing: 'o2' }))).toEqual(['b', undefined]);
    expect(covers(withPhoto(covered, 'b', { place: 'arches' }))).toEqual([undefined, undefined]);
    expect(covers(withPhoto(covered, 'a', null))).toEqual(['b', 'b']);
    const gone = withPhoto(covered, 'b', null);
    expect(covers(gone)).toEqual([undefined, undefined]);
    expect(gone.photos.map((p) => p.id)).toEqual(['a', 'c']);
  });
  it('chooses a cover, or none', () => {
    expect(covers(withCover(covered, { visit: 'zion' }, { photo: 'a' }))).toEqual(['a', 'b']);
    expect(covers(withCover(covered, { outing: 'o1' }, {}))).toEqual(['b', undefined]);
  });
});

describe('savePlacedTip', () => {
  const tip = { kind: 'tip' as const, category: 'camping', text: 'Book early' };
  const onHike = { slug: 'zion--narrows', ...tip };
  const onPark = { slug: 'zion', ...tip };
  /** Stands in for the API, which answers in turn. */
  function api(...replies: SaveResult<TipContent | null>[]) {
    const calls: unknown[][] = [];
    return { calls, edit: async (...call: unknown[]) => (calls.push(call), replies[calls.length - 1]) };
  }

  it('edits one that stays where it is', async () => {
    const { calls, edit } = api({ status: 'saved', current: tip });
    expect(await savePlacedTip(edit, onPark, { ...onPark, text: 'New' })).toEqual({ status: 'saved', current: onPark });
    expect(calls).toEqual([['zion', tip, { ...tip, text: 'New' }]]);
  });

  it('adds one before removing the other', async () => {
    const { calls, edit } = api({ status: 'saved', current: tip }, { status: 'saved', current: null });
    expect(await savePlacedTip(edit, onHike, onPark)).toEqual({ status: 'saved', current: onPark });
    expect(calls).toEqual([['zion', null, tip], ['zion--narrows', tip, null]]);
  });

  it("removes nothing when it couldn't be added", async () => {
    const { calls, edit } = api({ status: 'signed-out' });
    expect(await savePlacedTip(edit, onHike, onPark)).toEqual({ status: 'signed-out' });
    expect(calls).toHaveLength(1);
  });

  it('can finish a move that got halfway', async () => {
    const half = api({ status: 'saved', current: tip }, { status: 'failed', message: 'x' });
    expect(await savePlacedTip(half.edit, onHike, onPark)).toMatchObject({ status: 'failed', message: expect.stringMatching(/finish moving/) });
    const newer = { ...tip, text: 'New' };
    const rest = api({ status: 'conflict', current: tip }, { status: 'saved', current: newer }, { status: 'saved', current: null });
    expect(await savePlacedTip(rest.edit, onHike, { ...onPark, text: 'New' })).toEqual({ status: 'saved', current: { ...onPark, text: 'New' } });
    expect(rest.calls).toEqual([['zion', null, newer], ['zion', tip, newer], ['zion--narrows', tip, null]]);
  });

  it('shows the version that was changed somewhere else, where it was', async () => {
    const theirs = { ...tip, text: 'Theirs' };
    const { edit } = api({ status: 'saved', current: tip }, { status: 'conflict', current: theirs });
    expect(await savePlacedTip(edit, onHike, onPark)).toEqual({ status: 'conflict', current: { slug: 'zion--narrows', ...theirs } });
  });
});
