import { afterEach, describe, expect, it, vi } from 'vitest';
import { activityOf, fetchNewerTips, groupTips, shownOn, tidyTip, tipProblem, toggleShownOn, withTip, type TipContent } from './tips';
import { webAddress } from './webAddress';

const categories = [{ id: 'getting-there', name: 'Getting there' }, { id: 'camping', name: 'Camping and huts' }];
const tip = (id: string, category: string, heading?: string) => ({ id, kind: 'tip' as const, category, text: id, ...(heading && { heading }) });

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
    expect(tidyTip({ kind: 'tip', category: 'camping', heading: 'x', text: ' Huts ', link: { name: ' ', url: '' } })).toEqual({ kind: 'tip', category: 'camping', text: 'Huts' });
  });

  it('names a link after its site when it has no name', () => {
    expect(tidyTip({ kind: 'link', category: 'camping', link: { name: '', url: 'www.doc.govt.nz/huts' } }).link).toEqual({ name: 'doc.govt.nz', url: 'https://www.doc.govt.nz/huts' });
  });
});

describe('tipProblem', () => {
  it.each([
    [{ kind: 'tip', category: '', text: 'x' }, /category/],
    [{ kind: 'tip', category: 'other', text: 'x' }, /heading/],
    [{ kind: 'tip', category: 'camping' }, /Write the tip/],
    [{ kind: 'link', category: 'camping', text: 'x' }, /Add the web address/],
    [{ kind: 'link', category: 'camping', link: { name: 'x', url: 'javascript:alert(1)' } }, /web address/],
    [{ kind: 'link', category: 'camping', link: { name: 'x', url: '' } }, /web address/],
  ] satisfies [TipContent, RegExp][])('catches %j', (content, message) => {
    expect(tipProblem(content)).toMatch(message);
  });

  it('accepts a good one', () => {
    expect(tipProblem({ kind: 'link', category: 'camping', link: { name: 'x', url: 'https://a.nz' } })).toBeNull();
  });
});

it('adds, changes, moves and removes a tip', () => {
  const tips = { zion: [tip('a', 'camping'), tip('b', 'camping')] };
  const ids = (t: typeof tips) => t.zion.map((x) => x.id).join('');
  expect(ids(withTip(tips, 'zion', 'c', { kind: 'tip', category: 'gear', text: 'x' }) as typeof tips)).toBe('abc');
  const changed = withTip(tips, 'zion', 'a', { kind: 'tip', category: 'camping', text: 'New' });
  expect(changed.zion[0]).toEqual({ id: 'a', kind: 'tip', category: 'camping', text: 'New' });
  expect(ids(withTip(tips, 'zion', 'a', { kind: 'tip', category: 'gear', text: 'x' }) as typeof tips)).toBe('ba');
  expect(ids(withTip(tips, 'zion', 'a', null) as typeof tips)).toBe('b');
  expect(withTip(tips, 'arches', 'z', { kind: 'tip', category: 'gear', text: 'x' }).arches).toHaveLength(1);
});

describe("a park's tips on its excursions", () => {
  const activities = ['tour', 'day-hike', 'overnight-hike'].map((id) => ({ id, name: id }));
  const about = [{ id: 'weather', name: 'Weather' }, { id: 'camping', name: 'Camping', showOn: ['overnight-hike'] }];
  const on = (category: string, showOn?: string[]) => shownOn({ category, showOn }, about, activities);

  it('tells short hikes from overnight ones', () => {
    expect([activityOf({ type: 'hike', style: 'multi-day' }), activityOf({ type: 'hike', style: 'overnight' })]).toEqual(['overnight-hike', 'overnight-hike']);
    expect([activityOf({ type: 'hike', style: 'day-hike' }), activityOf({ type: 'hike', style: 'summit' })]).toEqual(['day-hike', 'day-hike']);
    expect(activityOf({ type: 'tour' })).toBe('tour');
  });

  it('follow their category, unless they say otherwise', () => {
    expect(on('weather')).toEqual(['tour', 'day-hike', 'overnight-hike']);
    expect(on('camping')).toEqual(['overnight-hike']);
    expect(on('other')).toHaveLength(3);
    expect(on('camping', ['tour'])).toEqual(['tour']);
    expect(on('weather', [])).toEqual([]);
  });

  it('follow it again once they show on the same ones', () => {
    const toggle = (category: string, id: string, showOn?: string[]) => toggleShownOn({ category, showOn }, id, about, activities);
    expect(toggle('camping', 'day-hike')).toEqual(['overnight-hike', 'day-hike']);
    expect(toggle('camping', 'day-hike', ['overnight-hike', 'day-hike'])).toBeUndefined();
    expect(toggle('camping', 'overnight-hike')).toEqual([]);
    expect(toggle('camping', 'overnight-hike', [])).toBeUndefined();
  });
});

describe('fetchNewerTips', () => {
  const saved = { zion: [tip('a', 'camping')], arches: [tip('b', 'camping')] };
  const answer = (body: unknown, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
  afterEach(() => vi.unstubAllGlobals());

  it('returns only changed tips', async () => {
    answer({ arches: saved.arches, zion: [{ text: 'a', kind: 'tip', category: 'camping', id: 'a' }] });
    expect(await fetchNewerTips(saved)).toBeNull();
    answer({ zion: saved.zion });
    expect(await fetchNewerTips(saved)).toEqual({ zion: saved.zion });
    answer({ ...saved, zion: [{ ...saved.zion[0], showOn: [] }] });
    expect(await fetchNewerTips(saved)).not.toBeNull();
  });

  it('keeps the saved copy when the API is down or wrong', async () => {
    answer({ error: 'no' }, 503);
    expect(await fetchNewerTips(saved)).toBeNull();
    answer({ hello: 'world' });
    expect(await fetchNewerTips(saved)).toBeNull();
  });
});
