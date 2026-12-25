import { describe, expect, it } from 'vitest';
import { area, distance, elevation, temperature, wind } from './units';

describe('units', () => {
  it('leaves US numbers as stored', () => {
    expect(distance.format(27.7, 'imperial')).toBe('27.7 mi');
    expect(elevation.format(5131, 'imperial')).toBe('5,131 ft');
    expect(area(147242, 'imperial')).toEqual(['Acres', '147,242']);
    expect([temperature(50, 'imperial'), wind(10, 'imperial')]).toEqual([50, '10 mph']);
  });

  it('converts for metric countries', () => {
    expect(distance.format(27.7, 'metric')).toBe('44.6 km');
    expect(elevation.format(5131, 'metric')).toBe('1,564 m');
    expect(area(194282, 'metric')).toEqual(['Area', '786 km²']);
    expect([temperature(50, 'metric'), wind(10, 'metric')]).toEqual([10, '16 km/h']);
  });
});
