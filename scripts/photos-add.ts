/**
 * Imports new photos for a place, then builds the web versions. macOS only (uses `sips`).
 *
 *   npm run photos:add -- olympic ~/Downloads/olympic-photos
 *   npm run photos:add -- olympic ~/Downloads/IMG_1234.HEIC --hike olympic--hurricane-hill
 *
 * Copies each photo to photos-src/<place>/ named by capture time (originals are never changed),
 * converts HEIC to JPEG, and with --hike also lists the photos on that hike.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { loadOwner, recordVisit, saveOwner } from './lib/owner';
import { isImage, photoId, processPlace, srcRoot } from './photos';

const root = join(import.meta.dirname, '..');

function fail(message: string): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

const { values, positionals } = parseArgs({ allowPositionals: true, options: { hike: { type: 'string' } } });
const [place, ...inputs] = positionals;
if (!place || !inputs.length) fail('usage: npm run photos:add -- <place-slug> <folder or files...> [--hike <hike-slug>]');
if (!existsSync(join(root, 'content/places', `${place}.md`))) fail(`no content/places/${place}.md`);
const owner = loadOwner();
if (values.hike && !owner.hikes.some((h) => h.trail === values.hike)) fail(`${values.hike} isn't logged yet. Run hike:new first.`);
if (values.hike && !values.hike.startsWith(`${place}--`)) fail(`${values.hike} is not a hike in ${place}`);

const files = inputs.flatMap((p) => {
  const path = resolve(p);
  if (!existsSync(path)) fail(`not found: ${p}`);
  return statSync(path).isDirectory() ? readdirSync(path).map((f) => join(path, f)) : [path];
}).filter(isImage).sort();
if (!files.length) fail('no images found');

/** "2026:05:24 19:07:15" -> "20260524-1907", or null when the photo has no capture time. */
function captureTime(file: string): string | null {
  const m = execFileSync('sips', ['-g', 'creation', file], { encoding: 'utf8' })
    .match(/creation: (\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)/);
  return m ? `${m[1]}${m[2]}${m[3]}-${m[4]}${m[5]}` : null;
}

const destDir = join(srcRoot, place);
mkdirSync(destDir, { recursive: true });
const added: string[] = [];
const years = new Set<number>();
let copied = 0;

for (const file of files) {
  const time = captureTime(file);
  if (time) years.add(Number(time.slice(0, 4)));
  else console.warn(`⚠ ${basename(file)} has no capture time, so it sorts by name`);
  const heic = /\.hei[cf]$/i.test(file);
  const ext = heic ? '.jpeg' : extname(file).toLowerCase();
  let stem = basename(file, extname(file)).replace(/^\d{8}-\d{4}_/, '');
  const destName = () => `${time ? `${time}_` : ''}${stem}${ext}`;
  const taken = () => readdirSync(destDir).some((f) => f !== destName() && photoId(f) === photoId(destName()));
  // Phones reuse IMG_ numbers, so tell a different photo with the same number apart by its date.
  if (taken()) stem += `-${time ?? copied + 1}`;
  if (taken()) fail(`${basename(file)}: a different photo already uses the id ${photoId(destName())}`);

  const dest = join(destDir, destName());
  if (!existsSync(dest)) {
    if (heic) execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '95', file, '--out', dest], { stdio: 'ignore' });
    else copyFileSync(file, dest);
    copied++;
  }
  added.push(photoId(destName()));
}

// Photos belong to a visit, so a first visit is logged from the dates they were taken.
if (!owner.visits.some((v) => v.place === place)) {
  if (!years.size) fail(`no visit to ${place} yet, and the photos have no dates. Log a hike there first.`);
  for (const y of years) recordVisit(owner, place, y);
  saveOwner(owner);
  console.log(`✔ Logged a first visit to ${place} (${[...years].join(', ')}), ranked last. Edit content/owner.json to move it.`);
}

const { count, made } = await processPlace(place);
console.log(`✔ ${place}: ${copied} new, ${added.length - copied} already there, ${count} in total (${made} files written)`);

if (values.hike) {
  const latest = loadOwner();
  const log = latest.hikes.find((h) => h.trail === values.hike)!;
  log.photos = [...new Set([...log.photos, ...added])];
  saveOwner(latest);
  console.log(`✔ Listed ${added.length} photo(s) on ${values.hike}`);
}
