import { describe, expect, it } from 'vitest';
import { detailsFromNps, type NpsPark } from './nps';

const park: NpsPark = {
  parkCode: 'seki',
  fullName: 'Sequoia & Kings Canyon National Parks',
  description: 'Big trees.',
  latitude: 36.5,
  longitude: -118.6,
  url: 'https://www.nps.gov/seki/',
  directionsUrl: '',
  weatherInfo: '',
  states: 'CA',
  entranceFees: [{ title: 'Entrance - Private Vehicle', cost: '35.00', description: 'Seven days' }],
  images: [{ url: 'https://www.nps.gov/a.jpg', altText: 'Trees', title: 'Grove', credit: '' }],
};

describe('detailsFromNps', () => {
  it('converts a park and leaves empty fields out', () => {
    expect(detailsFromNps('sequoia', park)).toEqual({
      source: 'NPS',
      location: { lat: 36.5, lng: -118.6 },
      description: 'Big trees.',
      officialUrl: 'https://www.nps.gov/seki/',
      fees: [{ title: 'Private Vehicle', usd: 35 }],
      images: [{ url: 'https://www.nps.gov/a.jpg', alt: 'Trees', title: 'Grove', credit: 'NPS' }],
    });
  });

  it('gives Kings Canyon its own pin, apart from Sequoia', () => {
    expect(detailsFromNps('kings-canyon', park).location).toEqual({ lat: 36.7468, lng: -118.9637 });
  });
});
