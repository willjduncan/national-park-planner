import { describe, expect, it } from 'vitest';
import { commonsCredit, detailsFromDoc } from './doc';

describe('detailsFromDoc', () => {
  it('converts a park, with the credit and date DOC asks for', () => {
    const park = { name: 'Tongariro National Park', location: { lat: -39.2, lng: 175.6 }, trackIds: ['a'] };
    expect(detailsFromDoc(park, '2026-12-24', 'https://www.doc.govt.nz/x/')).toEqual({
      source: 'DOC',
      location: { lat: -39.2, lng: 175.6 },
      officialUrl: 'https://www.doc.govt.nz/x/',
      fees: [],
      images: [],
      attribution:
        'Crown Copyright: Department of Conservation Te Papa Atawhai 2026. Data from December 24, 2026, and may be out of date.',
    });
  });
});

describe('commonsCredit', () => {
  it('names the photographer and license', () => {
    expect(commonsCredit('a.jpg', 'CC BY-SA 4.0', 'Ana')).toBe('Ana, CC BY-SA 4.0, via Wikimedia Commons');
    expect(commonsCredit('a.jpg', 'Public domain', '')).toBe('Public domain, via Wikimedia Commons');
  });

  it('refuses unknown licenses, and attribution licenses with nobody to credit', () => {
    expect(() => commonsCredit('a.jpg', 'CC BY-NC 4.0', 'Ana')).toThrow('license');
    expect(() => commonsCredit('a.jpg', 'CC BY 2.5', '')).toThrow('photoCredit');
  });
});
