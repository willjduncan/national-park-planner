import { describe, expect, it } from 'vitest';
import { describeWeather } from './weather';

describe('describeWeather', () => {
  it('maps WMO codes to labels', () => {
    expect(describeWeather(0).label).toBe('Clear');
    expect(describeWeather(51).label).toBe('Drizzle');
    expect(describeWeather(75).label).toBe('Snow');
    expect(describeWeather(99).label).toBe('Thunderstorms with hail');
  });

  it('handles unknown codes', () => {
    expect(describeWeather(42).label).toBe('Unknown');
  });
});
