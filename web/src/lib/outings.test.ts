import { describe, expect, it } from 'vitest';
import { localToday, outingForm, outingProblem, readOuting, tidyOuting, type OutingContent, type OutingForm } from './outings';
import { readYears, tidyVisit, visitProblem } from './visits';

const today = '2026-12-29';
const crossing = { slug: 'nz-tongariro--crossing' };
const saved: OutingContent = {
  excursion: crossing.slug, year: 2026, date: '2026-02-03', partial: true, miles: 4.83, gainFt: 1804, rating: 4, notes: 'Windy', company: { name: 'Shuttles', url: 'https://a.nz/x' },
};
const edit = (patch: Partial<OutingForm>, from: OutingContent | null = saved, units: 'metric' | 'imperial' = 'metric') =>
  readOuting({ ...outingForm(from, units), ...patch }, crossing, units, from);

describe('the outing form', () => {
  it('changes nothing until something is typed, even where the units are rounded', () => {
    expect(edit({})).toEqual(saved);
    expect(JSON.stringify(edit({}))).toBe(JSON.stringify(tidyOuting(saved)));
    const bare: OutingContent = { excursion: crossing.slug, year: 2025, partial: false };
    expect(edit({}, bare)).toEqual(bare);
  });

  it("asks for the date of a new one, rather than suggesting one, and needs nothing else", () => {
    expect(outingProblem(edit({}, null), today)).toBe('When was it?');
    expect(outingProblem(edit({ exact: false }, null), today)).toBe('When was it?');
    expect(edit({ date: today }, null)).toEqual({ excursion: crossing.slug, year: 2026, date: today, partial: false });
    expect(outingProblem(edit({ date: today }, null), today)).toBeNull();
  });

  it('takes the year from the date, or only the year', () => {
    expect(edit({ date: '2024-06-01' })).toMatchObject({ year: 2024, date: '2024-06-01' });
    expect(edit({ exact: false, year: '2019' })).not.toHaveProperty('date');
    expect(edit({ exact: false, year: '2019' }).year).toBe(2019);
  });

  it('converts what was typed to miles and feet', () => {
    expect(edit({ distance: '19.4', climb: '1,000' })).toMatchObject({ miles: 12.05, gainFt: 3281 });
    expect(edit({ distance: '12', climb: '1,000' }, null, 'imperial')).toMatchObject({ miles: 12, gainFt: 1000 });
    expect(edit({ distance: '', climb: ' ' })).not.toHaveProperty('miles');
  });

  it('leaves out what is empty', () => {
    expect(edit({ partial: false, distance: '', climb: '', rating: undefined, notes: ' ', companyName: '', companyUrl: ' ' })).toEqual({
      excursion: crossing.slug, year: 2026, date: '2026-02-03', partial: false,
    });
  });

  it.each<[Partial<OutingForm>, RegExp]>([
    [{ date: '' }, /When/],
    [{ exact: false, year: '' }, /When/],
    [{ exact: false, year: 'last' }, /When/],
    [{ exact: false, year: '202' }, /year/],
    [{ exact: false, year: '2027' }, /year/],
    [{ date: '2026-12-30' }, /hasn't happened/],
    [{ distance: 'far' }, /distance/],
    [{ distance: '0' }, /distance/],
    [{ climb: '-5' }, /climb/],
    [{ distance: '' }, /goes with/],
    [{ companyName: '' }, /name/],
    [{ companyUrl: 'javascript:alert(1)' }, /web address/],
  ])('explains %j', (patch, message) => {
    expect(outingProblem(edit(patch), today)).toMatch(message);
  });
});

it('knows the date here, not in London', () => {
  expect(localToday(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
});

describe('the years of a visit', () => {
  it('are read however they are typed', () => {
    expect(tidyVisit({ years: readYears(' 2026,2009; 2026 '), notes: ' ' })).toEqual({ years: [2009, 2026] });
    expect(readYears('')).toEqual([]);
  });

  it('are checked, but may be unknown', () => {
    expect(visitProblem({ years: [] }, today)).toBeNull();
    expect(visitProblem({ years: readYears('2021 and 2026') }, today)).toMatch(/like this/);
    expect(visitProblem({ years: [2027] }, today)).toMatch(/like this/);
  });
});
