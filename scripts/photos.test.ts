import { describe, expect, it } from 'vitest';
import { currentPhotos, photoId, withPhotos } from './photos';

describe('photoId', () => {
  it('drops the capture-time prefix and normalizes the name', () => {
    expect(photoId('20210714-0844_IMG_4162.jpeg')).toBe('img-4162');
    expect(photoId('20170316-1210_IMG_3780(1).jpeg')).toBe('img-3780-1');
    expect(photoId('Sunset at Delicate Arch.JPG')).toBe('sunset-at-delicate-arch');
  });
});

describe('photos frontmatter', () => {
  const md = '---\nname: Zion\nphotos: [img-2, img-1]\nvisited: true\n---\nNotes';

  it('reads the current order', () => {
    expect(currentPhotos(md)).toEqual(['img-2', 'img-1']);
    expect(currentPhotos(md.replace('[img-2, img-1]', '[]'))).toEqual([]);
  });

  it('rewrites only the photos line', () => {
    expect(withPhotos(md, ['img-1', 'img-3'])).toBe(
      '---\nname: Zion\nphotos: [img-1, img-3]\nvisited: true\n---\nNotes',
    );
  });
});
