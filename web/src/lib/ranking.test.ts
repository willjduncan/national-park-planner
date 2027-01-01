import { describe, expect, it } from 'vitest';
import { moveTo, rankingOf, step, toggleTie, withParksOf, type Ranking } from './ranking';

/** "a bc d" is a, then b and c tied, then d. */
const read = (s: string): Ranking => s.split(' ').map((group) => [...group]);
const show = (r: Ranking) => r.map((group) => group.join('')).join(' ');

it('groups parks by rank', () => {
  expect(show(rankingOf([{ place: 'd', rank: 3 }, { place: 'c', rank: 2 }, { place: 'a', rank: 1 }, { place: 'b', rank: 2 }]))).toBe('a bc d');
});

describe('dropping a park', () => {
  it.each([
    ['a b c d', 'd', 0, 'd a b c'],
    ['a b c d', 'a', 3, 'b c d a'],
    ['a b c d', 'b', 2, 'a c b d'],
    ['a bc d', 'd', 1, 'a d bc'],
    // Between two that are tied.
    ['a bc d', 'd', 2, 'a bcd'],
    ['a bc d', 'a', 1, 'abc d'],
    ['a bc d', 'a', 2, 'bc a d'],
    // Out of a tie.
    ['a bc d', 'c', 0, 'c a b d'],
    ['a bc d', 'c', 1, 'a c b d'],
    ['a bc d', 'b', 3, 'a c d b'],
    // Where it already was.
    ['a bc d', 'c', 2, 'a bc d'],
  ])('in %j, %s at %i', (before, place, index, after) => {
    expect(show(moveTo(read(before), place, index))).toBe(after);
  });
});

describe('moving a park one step', () => {
  it.each([
    ['a b c', 'b', -1, 'b a c'],
    ['a b c', 'b', 1, 'a c b'],
    ['a b c', 'a', -1, 'a b c'],
    ['a b c', 'c', 1, 'a b c'],
    ['a bc d', 'd', -1, 'a d bc'],
    ['a bc d', 'a', 1, 'bc a d'],
    ['a bc d', 'c', -1, 'a c b d'],
    ['a bc d', 'b', 1, 'a c b d'],
  ] as const)('in %j, %s by %i', (before, place, by, after) => {
    expect(show(step(read(before), place, by))).toBe(after);
  });
});

it.each([
  ['a b c', 'b', 'ab c'],
  ['ab c', 'b', 'a b c'],
  ['ab c', 'c', 'abc'],
  ['abc', 'b', 'a bc'],
  ['a b', 'a', 'a b'],
])('ties or separates: in %j, %s and the one above', (before, place, after) => {
  expect(show(toggleTie(read(before), place))).toBe(after);
});

it('keeps up with visits added or removed somewhere else', () => {
  expect(show(withParksOf(read('c ab d'), read('a b d e')))).toBe('ab d e');
});
