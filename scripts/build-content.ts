/**
 * Reads content/places and content/hikes, validates them, merges the NPS snapshot,
 * computes effort scores, and writes web/src/generated/content.json.
 * Exits non-zero on any invalid content so a bad file can never reach production.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import matter from 'gray-matter';
import { effortBand, effortScore } from './lib/effort';
import { HikeSchema, PlaceSchema } from './lib/schema';
import type { NpsPark } from './lib/nps';

const root = join(import.meta.dirname, '..');
const placesDir = join(root, 'content/places');
const hikesDir = join(root, 'content/hikes');
const npsFile = join(root, 'content/nps/parks.json');
const outDir = join(root, 'web/src/generated');

const errors: string[] = [];
const missingLinks: string[] = [];

function readMarkdown(dir: string) {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md') && !f.startsWith('_'))
    .sort()
    .map((file) => {
      const { data, content } = matter(readFileSync(join(dir, file), 'utf8'));
      return { file, data, body: content.replace(/<!--[\s\S]*?-->/g, '').trim() };
    });
}

const nps: Record<string, NpsPark> = existsSync(npsFile)
  ? JSON.parse(readFileSync(npsFile, 'utf8'))
  : {};
if (!existsSync(npsFile)) console.warn('⚠ No NPS snapshot yet. Run `npm run nps:snapshot`.');

const places = readMarkdown(placesDir).flatMap(({ file, data, body }) => {
  const parsed = PlaceSchema.safeParse(data);
  if (!parsed.success) {
    errors.push(`places/${file}: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
    return [];
  }
  const p = parsed.data;
  if (`${p.slug}.md` !== file) errors.push(`places/${file}: slug "${p.slug}" must match the filename`);
  if (p.visited && p.rank === undefined) errors.push(`places/${file}: visited places need a rank`);
  return [{ ...p, notes: body, nps: p.npsCode ? (nps[p.npsCode] ?? null) : null }];
});

const placePhotos = new Map(places.map((p) => [p.slug, new Set(p.photos)]));

const hikes = existsSync(hikesDir)
  ? readMarkdown(hikesDir).flatMap(({ file, data, body }) => {
      const parsed = HikeSchema.safeParse(data);
      if (!parsed.success) {
        errors.push(`hikes/${file}: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
        return [];
      }
      const h = parsed.data;
      const known = placePhotos.get(h.place);
      if (!known) errors.push(`hikes/${file}: unknown place "${h.place}"`);
      for (const id of h.photos) {
        if (known && !known.has(id)) errors.push(`hikes/${file}: photo "${id}" is not in places/${h.place}.md`);
      }
      if (h.completed.length > 0 && !h.alltrails && !h.guide) missingLinks.push(file);
      const score = effortScore(h.miles, h.gainFt);
      return [{ ...h, slug: basename(file, '.md'), effort: score, effortBand: effortBand(score), notes: body }];
    })
  : [];

if (errors.length) {
  console.error(`✖ ${errors.length} content error(s):\n  ${errors.join('\n  ')}`);
  process.exit(1);
}

if (missingLinks.length) console.warn(`⚠ ${missingLinks.length} completed hike(s) have no alltrails or guide link: ${missingLinks.join(', ')}`);

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'content.json'), JSON.stringify({ places, hikes }));
console.log(
  `✔ ${places.length} places (${places.filter((p) => p.visited).length} visited, ${places.filter((p) => p.nps).length} with NPS data), ${hikes.length} hikes`,
);
