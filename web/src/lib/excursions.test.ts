import { afterEach, describe, expect, it, vi } from 'vitest';
import { excursionForm, excursionProblem, fetchNewerExcursions, formatDays, listExcursions, readExcursion, readLocation, tidyExcursion, whereabouts, withExcursion, type ExcursionContent } from './excursions';

const angels: ExcursionContent = {
  name: 'Angels Landing',
  type: 'hike',
  style: 'day-hike',
  route: 'out-and-back',
  miles: 4.8,
  gainFt: 1699,
  bestMonths: [3, 4, 5, 9, 10, 11],
  alltrails: 'https://www.alltrails.com/trail/us/utah/angels-landing-trail',
};

describe('tidyExcursion', () => {
  it('drops what is empty, and what only hikes have', () => {
    expect(tidyExcursion({ ...angels, name: ' Tour ', type: 'tour', route: undefined, miles: undefined, gainFt: undefined, bestMonths: [], alltrails: ' ', permit: '' })).toEqual({ name: 'Tour', type: 'tour' });
  });

  it('puts months in order and cleans up a shared link', () => {
    const e = tidyExcursion({ ...angels, bestMonths: [9, 10, 11, 3, 4, 5], alltrails: 'www.alltrails.com/trail/us/utah/angels-landing-trail?sh=abc&utm_medium=share' });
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

  it.each([['3 to 4 days', '3-4'], ['3 – 4', '3-4'], ['3-4', '3-4'], ['4 days', '4'], ['1 day', '1'], ['', undefined]])('reads "%s" as days', (typed, days) => {
    const after = readExcursion({ ...excursionForm(angels, 'imperial'), style: 'multi-day', days: typed }, 'imperial', angels);
    expect(after.days).toBe(days);
    expect(excursionProblem(after)).toBeNull();
  });

  it('keeps hours or days, whichever suits the kind of hike', () => {
    const form = { ...excursionForm(angels, 'imperial'), hours: '4', days: '2' };
    expect(readExcursion(form, 'imperial', angels)).toEqual({ ...angels, estHours: 4 });
    expect(readExcursion({ ...form, style: 'overnight' }, 'imperial', angels)).toEqual({ ...angels, style: 'overnight', days: '2' });
  });
});

describe('excursionProblem', () => {
  it.each([
    [{ name: '' }, /name/],
    [{ miles: undefined }, /Add the distance/],
    [{ miles: NaN }, /Check the distance/],
    [{ gainFt: -1 }, /climb/],
    [{ estHours: 0 }, /hours/],
    [{ days: 'a few' }, /days/],
    [{ days: '4-3' }, /days/],
    [{ days: '0' }, /days/],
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

it('puts days in words', () => {
  expect(['1', '4', '3-4'].map(formatDays)).toEqual(['1 day', '4 days', '3 to 4 days']);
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

describe('outside the parks', () => {
  const valley: ExcursionContent = { name: 'Monument Valley', type: 'horseback-riding', area: 'Navajo Nation', regions: ['Utah', 'Arizona'], location: { lat: 36.98, lng: -110.1 } };

  it('keeps the area, states and pin through the form', () => {
    expect(readExcursion(excursionForm(valley, 'imperial'), 'imperial', valley)).toEqual(valley);
    expect(readExcursion({ ...excursionForm(valley, 'imperial'), area: ' ', location: '' }, 'imperial', valley)).toEqual({ name: valley.name, type: valley.type, regions: valley.regions });
  });

  it('says where it is', () => {
    expect(whereabouts(valley)).toBe('Navajo Nation, Utah and Arizona');
    expect(whereabouts({ regions: ['Otago'] })).toBe('Otago');
  });

  it.each([
    ['36.98, -110.1', { lat: 36.98, lng: -110.1 }],
    ['(−44.69123456,168.8)', { lat: -44.69123, lng: 168.8 }],
    ['Utah', undefined],
    ['36.98', undefined],
  ])('reads %j', (typed, expected) => expect(readLocation(typed)).toEqual(expected));

  it.each(['somewhere', '91, 0', '0, 181'])('explains coordinates it cannot use: %s', (location) => {
    expect(excursionProblem(readExcursion({ ...excursionForm(valley, 'imperial'), location }, 'imperial', valley))).toMatch(/coordinates/);
  });
});
