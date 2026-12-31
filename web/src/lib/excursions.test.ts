import { afterEach, describe, expect, it, vi } from 'vitest';
import { excursionForm, excursionProblem, fetchNewerExcursions, listExcursions, readExcursion, tidyExcursion, withExcursion, type ExcursionContent } from './excursions';

const angels: ExcursionContent = {
  name: 'Angels Landing',
  type: 'hike',
  style: 'day-hike',
  route: 'out-and-back',
  miles: 4.8,
  gainFt: 1699,
  bestSeason: ['spring', 'fall'],
  alltrails: 'https://www.alltrails.com/trail/us/utah/angels-landing-trail',
};

describe('tidyExcursion', () => {
  it('drops what is empty, and what only hikes have', () => {
    expect(tidyExcursion({ ...angels, name: ' Tour ', type: 'tour', route: undefined, miles: undefined, gainFt: undefined, bestSeason: [], alltrails: ' ', permit: '' })).toEqual({ name: 'Tour', type: 'tour' });
  });

  it('puts seasons in order and cleans up a shared link', () => {
    const e = tidyExcursion({ ...angels, bestSeason: ['fall', 'spring'], alltrails: 'www.alltrails.com/trail/us/utah/angels-landing-trail?sh=abc&utm_medium=share' });
    expect(e).toEqual(angels);
  });
});

describe('the form', () => {
  it('changes nothing that was not touched, in either unit', () => {
    expect(readExcursion(excursionForm(angels, 'metric'), 'metric', angels)).toEqual(angels);
    expect(readExcursion(excursionForm(angels, 'imperial'), 'imperial', angels)).toEqual(angels);
  });

  it('converts what was typed', () => {
    const form = { ...excursionForm(null, 'metric'), name: 'Kepler Track', distance: '60', climb: '2,000' };
    expect(readExcursion(form, 'metric', null)).toEqual({ name: 'Kepler Track', type: 'hike', style: 'day-hike', miles: 37.28, gainFt: 6562 });
  });
});

describe('excursionProblem', () => {
  it.each([
    [{ name: '' }, /name/],
    [{ miles: undefined }, /Add the distance/],
    [{ miles: NaN }, /Check the distance/],
    [{ gainFt: -1 }, /climb/],
    [{ estHours: 0 }, /hours/],
    [{ alltrails: 'https://notalltrails.com/x' }, /AllTrails/],
    [{ alltrails: 'not a link' }, /AllTrails/],
    [{ guide: 'javascript:alert(1)' }, /guide/],
  ] satisfies [Partial<ExcursionContent>, RegExp][])('catches %j', (change, message) => {
    expect(excursionProblem({ ...angels, ...change })).toMatch(message);
  });

  it('accepts a good one', () => {
    expect(excursionProblem(angels)).toBeNull();
    expect(excursionProblem({ name: 'Tour', type: 'tour' })).toBeNull();
  });
});

it('knows the park from the slug, and adds, changes and removes', () => {
  const all = withExcursion({}, 'zion--angels-landing', angels);
  expect(listExcursions(all)).toEqual([{ slug: 'zion--angels-landing', place: 'zion', ...angels }]);
  expect(withExcursion(all, 'zion--angels-landing', { ...angels, miles: 5 })['zion--angels-landing'].miles).toBe(5);
  expect(withExcursion(all, 'zion--angels-landing', null)).toEqual({});
});

describe('fetchNewerExcursions', () => {
  const saved = { 'zion--angels-landing': angels };
  const answer = (body: unknown, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
  afterEach(() => vi.unstubAllGlobals());

  it('returns only what changed', async () => {
    const { name, ...rest } = angels;
    answer({ 'zion--angels-landing': { ...rest, name } });
    expect(await fetchNewerExcursions(saved)).toBeNull();
    answer({ 'zion--angels-landing': { ...angels, miles: 5 } });
    expect(await fetchNewerExcursions(saved)).not.toBeNull();
  });

  it('keeps the saved copy when the API is down, empty or wrong', async () => {
    for (const [body, status] of [[{ error: 'no' }, 503], [{}, 200], [{ hello: 'world' }, 200]] as const) {
      answer(body, status);
      expect(await fetchNewerExcursions(saved)).toBeNull();
    }
  });
});
