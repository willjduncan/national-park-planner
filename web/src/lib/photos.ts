/** Prepares photos on the phone or computer they're on. Only the smaller copy made here is ever sent. */

/** The API makes nothing larger (api/src/Api/Services/PhotoResizer.cs), or taller than its limit. */
const MAX_WIDTH = 1600;
const MAX_HEIGHT = 5000;

/**
 * When a photo was taken, where it was taken, such as "2021-06-15T11:53". Phones write it inside the file.
 * It's found by its label, so this works for JPEG and for the iPhone's HEIC. Nothing else is read.
 *
 * @returns undefined when it isn't there: screenshots, edited copies, and phones that leave it out
 */
export function captureTime(file: ArrayBuffer): string | undefined {
  const bytes = new Uint8Array(file);
  const label = [0x45, 0x78, 0x69, 0x66, 0, 0]; // "Exif", then two zeros.
  for (let at = bytes.indexOf(label[0]); at >= 0; at = bytes.indexOf(label[0], at + 1)) {
    if (!label.every((b, i) => bytes[at + i] === b)) continue;
    // HEIC files also use the label in their list of contents, where no time follows.
    const time = readTime(new DataView(file, at + label.length));
    if (time) return time;
  }
  return undefined;
}

const DETAILS = 0x8769;
const TAKEN = 0x9003;

/** Exif is a list of numbered entries, one of which points to a second list with the time. */
function readTime(exif: DataView): string | undefined {
  try {
    const order = exif.getUint16(0);
    if (order !== 0x4949 && order !== 0x4d4d) return undefined;
    const little = order === 0x4949;
    const find = (list: number, tag: number) => {
      const count = exif.getUint16(list, little);
      for (let i = 0; i < count; i++) {
        const entry = list + 2 + i * 12;
        if (exif.getUint16(entry, little) === tag) return exif.getUint32(entry + 8, little);
      }
      return undefined;
    };
    const details = find(exif.getUint32(4, little), DETAILS);
    const taken = details && find(details, TAKEN);
    if (!taken) return undefined;
    const text = String.fromCharCode(...Array.from({ length: 16 }, (_, i) => exif.getUint8(taken + i)));
    const [, y, mo, d, h, mi] = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)$/.exec(text) ?? [];
    const time = `${y}-${mo}-${d}T${h}:${mi}`;
    // Cameras without a clock write zeros.
    return Number(y) >= 1900 && !Number.isNaN(Date.parse(time)) ? time : undefined;
  } catch {
    return undefined; // It points outside the file.
  }
}

/** The size to send: never wider than the site shows, and never enlarged. */
export function fit(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, MAX_WIDTH / width, MAX_HEIGHT / height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/**
 * A smaller copy, the right way up. Drawing it again leaves out everything but the picture, including the location.
 * JPEG, because Safari can't write WebP.
 */
export async function shrink(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { width, height } = fit(image.naturalWidth, image.naturalHeight);
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const context = canvas.getContext('2d')!;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, width, height);
    const copy = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.92));
    // Phones limit the memory for this, and only free it when told to.
    canvas.width = canvas.height = 0;
    if (!copy) throw new Error('The browser ran out of memory.');
    return copy;
  } finally {
    URL.revokeObjectURL(url);
  }
}
