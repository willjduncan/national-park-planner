import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchNewerTips, groupTips, tidyTip, tipProblem, webAddress, withTip } from './tips';

const categories = [{ id: 'getting-there', name: 'Getting there' }, { id: 'camping', name: 'Camping and huts' }];
const tip = (id: string, category: string, heading?: string) => ({ id, category, text: id, ...(heading && { heading }) });

it('groups tips in the same order everywhere, with their own headings last', () => {
  const tips = [tip('a', 'other', 'Tides'), tip('b', 'camping'), tip('c', 'other', 'tides'), tip('d', 'getting-there'), tip('e', 'camping')];
  expect(groupTips(tips, categories).map((g) => [g.name, g.tips.map((t) => t.id).join('')])).toEqual([
    ['Getting there', 'd'],
    ['Camping and huts', 'be'],
    ['Tides', 'ac'],
  ]);
});

it('completes a web address', () => {
  expect(webAddress(' doc.govt.nz/huts ')).toBe('https://doc.govt.nz/huts');
  expect(webAddress('http://a.nz')).toBe('http://a.nz');
  expect(webAddress('')).toBe('');
});

describe('tidyTip', () => {
  it('leaves out what is empty', () => {
    expect(tidyTip({ category: 'camping', heading: 'x', text: ' Huts ', link: { name: ' ', url: '' } })).toEqual({ category: 'camping', text: 'Huts' });
  });

  it('names a link after its site when it has no name', () => {
    expect(tidyTip({ category: 'camping', link: { name: '', url: 'www.doc.govt.nz/huts' } }).link).toEqual({ name: 'doc.govt.nz', url: 'https://www.doc.govt.nz/huts' });
  });
});

describe('tipProblem', () => {
  it.each([
    [{ category: '', text: 'x' }, /category/],
    [{ category: 'other', text: 'x' }, /heading/],
    [{ category: 'camping' }, /Write a tip/],
    [{ category: 'camping', link: { name: 'x', url: 'javascript:alert(1)' } }, /web address/],
    [{ category: 'camping', link: { name: 'x', url: '' } }, /web address/],
  ])('catches %j', (content, message) => {
    expect(tipProblem(content)).toMatch(message);
  });

  it('accepts a good one', () => {
    expect(tipProblem({ category: 'camping', link: { name: 'x', url: 'https://a.nz' } })).toBeNull();
  });
});

it('adds, changes, moves and removes a tip', () => {
  const tips = { zion: [tip('a', 'camping'), tip('b', 'camping')] };
  const ids = (t: typeof tips) => t.zion.map((x) => x.id).join('');
  expect(ids(withTip(tips, 'zion', 'c', { category: 'gear', text: 'x' }) as typeof tips)).toBe('abc');
  const changed = withTip(tips, 'zion', 'a', { category: 'camping', text: 'New' });
  expect(changed.zion[0]).toEqual({ id: 'a', category: 'camping', text: 'New' });
  expect(ids(withTip(tips, 'zion', 'a', { category: 'gear', text: 'x' }) as typeof tips)).toBe('ba');
  expect(ids(withTip(tips, 'zion', 'a', null) as typeof tips)).toBe('b');
  expect(withTip(tips, 'arches', 'z', { category: 'gear', text: 'x' }).arches).toHaveLength(1);
});

describe('fetchNewerTips', () => {
  const saved = { zion: [tip('a', 'camping')], arches: [tip('b', 'camping')] };
  const answer = (body: unknown, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
  afterEach(() => vi.unstubAllGlobals());

  it('returns only changed tips', async () => {
    answer({ arches: saved.arches, zion: [{ text: 'a', category: 'camping', id: 'a' }] });
    expect(await fetchNewerTips(saved)).toBeNull();
    answer({ zion: saved.zion });
    expect(await fetchNewerTips(saved)).toEqual({ zion: saved.zion });
  });

  it('keeps the saved copy when the API is down or wrong', async () => {
    answer({ error: 'no' }, 503);
    expect(await fetchNewerTips(saved)).toBeNull();
    answer({ hello: 'world' });
    expect(await fetchNewerTips(saved)).toBeNull();
  });
});
