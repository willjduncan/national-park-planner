import { describe, expect, it } from 'vitest';
import { effortBand, effortScore } from './effort';

describe('effortScore', () => {
  it('applies the Shenandoah formula', () => {
    // Navajo Knob: 9.5 mi, 2,725 ft → √51,775 ≈ 228
    expect(effortScore(9.5, 2725)).toBe(228);
  });

  it('is null without elevation gain', () => {
    expect(effortScore(5, undefined)).toBeNull();
  });
});

describe('effortBand', () => {
  it.each([
    [0, 'Easy'],
    [49, 'Easy'],
    [50, 'Moderate'],
    [127, 'Hard'],
    [199, 'Very hard'],
    [228, 'Brutal'],
  ])('%i → %s', (score, band) => {
    expect(effortBand(score)).toBe(band);
  });

  it('is null without a score', () => {
    expect(effortBand(null)).toBeNull();
  });
});
