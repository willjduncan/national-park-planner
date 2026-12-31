import { expect, it } from 'vitest';
import { formatMonths, sortMonths } from './months';

it.each([
  [[5, 4, 3, 2, 1, 12, 11, 10], [10, 11, 12, 1, 2, 3, 4, 5], 'October to May'],
  [[9, 10, 11, 3, 4, 5], [3, 4, 5, 9, 10, 11], 'March to May, September to November'],
  [[1, 12, 6, 6], [12, 1, 6], 'December to January, June'],
  [[1, 2], [1, 2], 'January to February'],
  [[11, 12], [11, 12], 'November to December'],
  [[7], [7], 'July'],
  [[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 'All year'],
  [[], [], ''],
])('puts %j in order and in words', (months, sorted, words) => {
  expect(sortMonths(months)).toEqual(sorted);
  expect(formatMonths(months)).toBe(words);
});
