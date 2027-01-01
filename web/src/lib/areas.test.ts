import { describe, expect, it } from 'vitest';
import { areaSlug, groupByArea } from './areas';
import type { Excursion } from './profile';

const trip = (name: string, area?: string, location?: Excursion['location']): Excursion => ({
  slug: `nz--${name.toLowerCase().replaceAll(' ', '-')}`, place: 'nz', name, type: 'hike', area, location,
});

describe('areaSlug', () => {
  it('starts with the country and ignores accents and capitals', () => {
    expect(areaSlug(trip('Roys Peak', 'Wānaka'))).toBe('nz--wanaka');
    expect(areaSlug(trip('Roys Peak', 'wanaka'))).toBe('nz--wanaka');
  });

  it('needs an area', () => {
    expect(areaSlug(trip('Roys Peak'))).toBeUndefined();
  });
});

describe('groupByArea', () => {
  const mclean = trip('McLean Falls', 'The Catlins', { lat: -46, lng: 169 });
  const slope = trip('Slope Point', 'The Catlins', { lat: -47, lng: 170 });
  const unplaced = trip('Koropuku Falls', 'the catlins');
  const roys = trip('Roys Peak', 'Wānaka', { lat: -44, lng: 169 });

  it('makes one stop of the trips in an area, in the middle of those with a pin', () => {
    expect(groupByArea([mclean, slope, unplaced])).toEqual([
      { path: '/areas/nz--the-catlins', name: 'The Catlins', trips: [mclean, slope, unplaced], location: { lat: -46.5, lng: 169.5 } },
    ]);
  });

  it('opens a trip directly when it is alone in its area, and sorts everything by name', () => {
    expect(groupByArea([slope, roys, mclean]).map((s) => s.path)).toEqual(['/hikes/nz--roys-peak', '/areas/nz--the-catlins']);
  });

  it('keeps trips without an area apart', () => {
    expect(groupByArea([trip('Big Hill'), trip('Ada Loop')]).map((s) => s.name)).toEqual(['Ada Loop', 'Big Hill']);
  });

  it('has no pin when none of its trips has one', () => {
    expect(groupByArea([unplaced, trip('Nugget Point', 'The Catlins')])[0].location).toBeUndefined();
  });
});
