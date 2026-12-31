import { expect, it } from 'vitest';
import { slugify } from './slugify';

it('slugifies names with accents and apostrophes', () => {
  expect(slugify("Devil's Garden")).toBe('devils-garden');
  expect(slugify('Mount ʻAlava')).toBe('mount-alava');
  expect(slugify('Pīpīwai Trail')).toBe('pipiwai-trail');
});
