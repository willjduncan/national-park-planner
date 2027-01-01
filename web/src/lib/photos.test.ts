import { describe, expect, it } from 'vitest';
import { captureTime, fit } from './photos';

/** An Exif block with only what's needed, laid out as phones do. */
function exif(time: string, little = false, detailsAt = 26): number[] {
  const bytes = new Uint8Array(64);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, little ? 0x4949 : 0x4d4d);
  view.setUint16(2, 42, little);
  view.setUint32(4, 8, little);
  const list = (at: number, tag: number, value: number) => {
    view.setUint16(at, 1, little);
    view.setUint16(at + 2, tag, little);
    view.setUint32(at + 10, value, little);
  };
  list(8, 0x8769, detailsAt);
  list(26, 0x9003, 44);
  bytes.set(new TextEncoder().encode(time), 44);
  return [...new TextEncoder().encode('Exif\0\0'), ...bytes];
}
const file = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...new TextEncoder().encode(p)] : p))).buffer;

describe('captureTime', () => {
  it('reads the time in either byte order', () => {
    expect(captureTime(file([0xff, 0xd8, 0xff, 0xe1, 0, 72], exif('2021:06:15 11:53:20')))).toBe('2021-06-15T11:53');
    expect(captureTime(file([0xff, 0xd8, 0xff, 0xe1, 0, 72], exif('2021:06:15 11:53:20', true)))).toBe('2021-06-15T11:53');
  });
  it("isn't misled by the label in a HEIC file's list of contents", () => {
    expect(captureTime(file('ftypheic infe Exif\0\0\0\u0015infe', exif('2021:06:15 11:53:20')))).toBe('2021-06-15T11:53');
  });
  it('is undefined when there is no usable time', () => {
    expect(captureTime(file())).toBeUndefined();
    expect(captureTime(file('EEEExif'))).toBeUndefined();
    expect(captureTime(file(exif('0000:00:00 00:00:00')))).toBeUndefined();
    expect(captureTime(file(exif('    :  :     :  :  ')))).toBeUndefined();
    expect(captureTime(file(exif('2021:06:15 11:53:20', false, 60_000)))).toBeUndefined();
  });
});

describe('fit', () => {
  it('limits the width, as the files already on the site do', () => {
    expect(fit(4032, 3024)).toEqual({ width: 1600, height: 1200 });
    expect(fit(3024, 4032)).toEqual({ width: 1600, height: 2133 });
    expect(fit(1080, 1920)).toEqual({ width: 1080, height: 1920 });
    expect(fit(1000, 20_000)).toEqual({ width: 250, height: 5000 });
  });
});
