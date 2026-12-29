import { describe, expect, it } from 'vitest';
import { fromGuideRows, newGuideRows } from './guides';
import { GuidesSchema, type Guides } from './schema';

const guides: Guides = {
  zion: [{ type: 'camping', text: 'Book early' }],
  'zion--narrows': [{ type: 'other', title: 'Tides', links: [{ name: 'Chart', url: 'https://example.com' }] }],
};

describe('guides in storage', () => {
  it('lose nothing on the way there and back', () => {
    expect(fromGuideRows(newGuideRows(guides, []))).toEqual(guides);
  });

  it('are never written over, even when emptied on the site', () => {
    const existing = [{ partitionKey: 'guide', rowKey: 'zion', sections: '[]' }];
    expect(newGuideRows(guides, existing).map((r) => r.rowKey)).toEqual(['zion--narrows']);
    expect(fromGuideRows(existing)).toEqual({});
  });
});

describe('a guide section', () => {
  it.each([
    ['an unknown type', [{ type: 'parking', text: 'x' }]],
    ['nothing in it', [{ type: 'camping' }]],
    ['its own kind but no title', [{ type: 'other', text: 'x' }]],
    ['a title it does not need', [{ type: 'camping', title: 'Mine', text: 'x' }]],
    ['a link that is not a web address', [{ type: 'camping', links: [{ name: 'x', url: 'javascript:alert(1)' }] }]],
    ['the same type as another', [{ type: 'camping', text: 'x' }, { type: 'camping', text: 'y' }]],
  ])('is rejected with %s', (_, sections) => {
    expect(GuidesSchema.safeParse({ zion: sections }).success).toBe(false);
  });
});
