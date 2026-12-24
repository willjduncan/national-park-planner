/**
 * Turns originals in photos-src/<place-slug>/ (gitignored) into web-ready WebP images in
 * web/public/photos/<place-slug>/<id>-<width>.webp, and lists them in content/places/<slug>.md.
 *
 * - Every output is stripped of all metadata (EXIF, GPS, camera) and the script verifies it.
 * - Orientation is baked in from EXIF before stripping, so photos stay upright.
 * - It is incremental: outputs newer than their source are skipped.
 * - The `photos:` order in the place file is kept; new photos are appended in filename order
 *   (filenames start with the capture time). The first photo is the park's hero image.
 *   Reorder that list to choose the hero. Photos removed from photos-src are pruned.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import sharp from 'sharp';

export const WIDTHS = [480, 1024, 1600] as const;
const QUALITY = 74;

const root = join(import.meta.dirname, '..');
export const srcRoot = join(root, 'photos-src');
const outRoot = join(root, 'web/public/photos');
const placesDir = join(root, 'content/places');

export const isImage = (f: string) => /\.(jpe?g|png|hei[cf]|webp|tiff?)$/i.test(f);

/** "20210714-0844_IMG_3780 (1).jpeg" -> "img-3780-1" */
export function photoId(file: string): string {
  const stem = basename(file, extname(file)).replace(/^\d{8}-\d{4}_/, '');
  return stem.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** Replace the single-line `photos: [...]` entry in a place file's frontmatter. */
export function withPhotos(markdown: string, ids: string[]): string {
  const line = `photos: [${ids.join(', ')}]`;
  if (!/^photos:.*$/m.test(markdown)) throw new Error('place file has no photos: line');
  return markdown.replace(/^photos:.*$/m, line);
}

export function currentPhotos(markdown: string): string[] {
  const m = markdown.match(/^photos:\s*\[(.*)\]\s*$/m);
  return m ? m[1].split(',').map((s) => s.trim()).filter(Boolean) : [];
}

export async function processPlace(slug: string) {
  const placeFile = join(placesDir, `${slug}.md`);
  if (!existsSync(placeFile)) throw new Error(`photos-src/${slug}: no content/places/${slug}.md`);

  const files = readdirSync(join(srcRoot, slug)).filter(isImage).sort();
  const outDir = join(outRoot, slug);
  mkdirSync(outDir, { recursive: true });

  const ids: string[] = [];
  let made = 0;
  for (const file of files) {
    const id = photoId(file);
    if (ids.includes(id)) throw new Error(`photos-src/${slug}: two files map to id "${id}"`);
    ids.push(id);

    const src = join(srcRoot, slug, file);
    const srcTime = statSync(src).mtimeMs;
    for (const w of WIDTHS) {
      const out = join(outDir, `${id}-${w}.webp`);
      if (existsSync(out) && statSync(out).mtimeMs >= srcTime) continue;
      // sharp drops all metadata unless asked to keep it; rotate() applies EXIF orientation first.
      await sharp(src).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: QUALITY }).toFile(out);
      const meta = await sharp(out).metadata();
      if (meta.exif || meta.xmp || meta.iptc) throw new Error(`${out} still has metadata`);
      made++;
    }
  }

  // Prune outputs whose source is gone.
  const keep = new Set(ids.flatMap((id) => WIDTHS.map((w) => `${id}-${w}.webp`)));
  for (const f of readdirSync(outDir)) if (!keep.has(f)) rmSync(join(outDir, f));

  const md = readFileSync(placeFile, 'utf8');
  const existing = currentPhotos(md).filter((id) => ids.includes(id));
  const ordered = [...existing, ...ids.filter((id) => !existing.includes(id))];
  writeFileSync(placeFile, withPhotos(md, ordered));
  return { count: ids.length, made };
}

if (import.meta.main ?? process.argv[1]?.endsWith('photos.ts')) {
  if (!existsSync(srcRoot)) {
    console.error('✖ No photos-src/ folder. Put originals in photos-src/<place-slug>/.');
    process.exit(1);
  }
  const slugs = readdirSync(srcRoot).filter((d) => statSync(join(srcRoot, d)).isDirectory()).sort();
  let total = 0;
  let written = 0;
  for (const slug of slugs) {
    const { count, made } = await processPlace(slug);
    total += count;
    written += made;
    console.log(`  ${slug}: ${count} photos${made ? ` (${made} files written)` : ''}`);
  }
  console.log(`✔ ${total} photos across ${slugs.length} places, ${written} files written`);
}
