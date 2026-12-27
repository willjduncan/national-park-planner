/**
 * Turns originals in photos-src/<place-slug>/ (gitignored) into web-ready WebP images in
 * photos-web/<place-slug>/<id>-<width>.webp (gitignored), and lists them on that place's visit in content/owner.json.
 *
 * - Every output is stripped of all metadata (EXIF, GPS, camera) and the script verifies it.
 * - Orientation is baked in from EXIF before stripping, so photos stay upright.
 * - It is incremental: outputs newer than their source are skipped.
 * - The `photos` order on the visit is kept; new photos are appended in filename order
 *   (filenames start with the capture time). The first photo is the park's hero image.
 *   Reorder that list to choose the hero. Photos removed from photos-src are pruned.
 */
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import sharp from 'sharp';
import { loadOwner, saveOwner } from './lib/owner';

export const WIDTHS = [480, 1024, 1600] as const;
const QUALITY = 74;

const root = join(import.meta.dirname, '..');
export const srcRoot = join(root, 'photos-src');
/** Resized photos, ready for `npm run storage:import` to upload. */
export const webRoot = join(root, 'photos-web');

export const isImage = (f: string) => /\.(jpe?g|png|hei[cf]|webp|tiff?)$/i.test(f);

/** "20210714-0844_IMG_3780 (1).jpeg" -> "img-3780-1" */
export function photoId(file: string): string {
  const stem = basename(file, extname(file)).replace(/^\d{8}-\d{4}_/, '');
  return stem.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** Keep the current order, drop photos that are gone, and append new ones. */
export function mergeOrder(current: string[], ids: string[]): string[] {
  const kept = current.filter((id) => ids.includes(id));
  return [...kept, ...ids.filter((id) => !kept.includes(id))];
}

export async function processPlace(slug: string) {
  const owner = loadOwner();
  const visit = owner.visits.find((v) => v.place === slug);
  if (!visit) throw new Error(`photos-src/${slug}: no visit to ${slug} in content/owner.json`);

  const files = readdirSync(join(srcRoot, slug)).filter(isImage).sort();
  const outDir = join(webRoot, slug);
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

  visit.photos = mergeOrder(visit.photos, ids);
  saveOwner(owner);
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
