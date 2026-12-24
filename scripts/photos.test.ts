import { describe, expect, it } from 'vitest';
import { mergeOrder, photoId } from './photos';

describe('photoId', () => {
  it('drops the capture-time prefix and normalizes the name', () => {
    expect(photoId('20210714-0844_IMG_4162.jpeg')).toBe('img-4162');
    expect(photoId('20170316-1210_IMG_3780(1).jpeg')).toBe('img-3780-1');
    expect(photoId('Sunset at Delicate Arch.JPG')).toBe('sunset-at-delicate-arch');
  });
});

describe('mergeOrder', () => {
  it('keeps the order, drops missing photos and appends new ones', () => {
    expect(mergeOrder(['b', 'gone', 'a'], ['a', 'b', 'c'])).toEqual(['b', 'a', 'c']);
  });
});
