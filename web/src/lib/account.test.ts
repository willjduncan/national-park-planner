import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadAccount, saveEdit, saveTipEdit, withEdit } from './account';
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

describe('saveEdit', () => {
  const save = () => saveEdit('outings', 'o1', { notes: 'Old' }, { notes: 'New', rating: 5 });

  it('sends the edit with what it replaces', async () => {
    answer({ '/api/me/outings/o1': [200, { notes: 'New', rating: 5 }] });
    expect(await save()).toEqual({ status: 'saved', reply: { notes: 'New', rating: 5 } });
    const [, init] = vi.mocked(fetch).mock.calls[0];
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(init!.body as string)).toEqual({ notes: 'New', rating: 5, before: { notes: 'Old' } });
  });

  it.each([
    [409, { error: 'changed', current: { notes: 'Theirs' } }, { status: 'conflict', current: { notes: 'Theirs' } }],
    // Static Web Apps answers this one itself, without JSON.
    [401, '<html>', { status: 'signed-out' }],
    [400, { error: 'Too long.' }, { status: 'failed', message: 'Too long.' }],
  ])('explains a %i', async (status, body, expected) => {
    answer({ '/api/me/outings/o1': [status, body] });
    expect(await save()).toEqual(expected);
  });

  it('says when it is offline', async () => {
    answer({});
    expect(await save()).toMatchObject({ status: 'failed' });
  });
});

describe('saveTipEdit', () => {
  const tip = { kind: 'tip' as const, category: 'camping', text: 'New' };

  it('replies with the saved tip', async () => {
    answer({ '/api/tips/zion/t1': [200, { tip }] });
    expect(await saveTipEdit('zion', 't1', null, tip)).toEqual({ status: 'saved', reply: { tip } });
  });

  it('says when the tip was removed meanwhile', async () => {
    answer({ '/api/tips/zion/t1': [409, { error: 'changed' }] });
    expect(await saveTipEdit('zion', 't1', tip, null)).toEqual({ status: 'conflict', current: null });
  });
});

describe('withEdit', () => {
  it('changes only that record', () => {
    const edited = withEdit(profile, 'outings', 'o2', { notes: 'Again' });
    expect(edited.outings[1]).toMatchObject({ id: 'o2', year: 2026, notes: 'Again', rating: undefined });
    expect(edited.outings[0]).toBe(profile.outings[0]);
    expect(withEdit(profile, 'visits', 'zion', {}).visits[0].notes).toBeUndefined();
  });
});
