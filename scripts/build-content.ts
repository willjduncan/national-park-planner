/**
 * Reads the shared places and trails and the owner's history, validates them, merges the
 * source snapshots, and writes web/src/generated/content.json. The site joins them (web/src/lib/profile.ts).
 * Exits non-zero on any invalid content so a bad file can never reach production.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import matter from 'gray-matter';
import type { ZodError } from 'zod';
import { countries, PlaceSchema, ProfileSchema, TrailSchema } from './lib/schema';
import { detailsFromNps, type NpsPark } from './lib/nps';

const root = join(import.meta.dirname, '..');
const placesDir = join(root, 'content/places');
const trailsDir = join(root, 'content/trails');
const ownerFile = join(root, 'content/owner.json');
const npsFile = join(root, 'content/nps/parks.json');
const outDir = join(root, 'web/src/generated');

const errors: string[] = [];
const missingLinks: string[] = [];

function readMarkdown(dir: string) {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md') && !f.startsWith('_'))
    .sort()
    .map((file) => {
      const { data } = matter(readFileSync(join(dir, file), 'utf8'));
      return { file, data };
    });
}

const nps: Record<string, NpsPark> = existsSync(npsFile)
  ? JSON.parse(readFileSync(npsFile, 'utf8'))
  : {};
if (!existsSync(npsFile)) console.warn('⚠ No NPS snapshot yet. Run `npm run nps:snapshot`.');

const issues = (e: ZodError) => e.issues.map((i) => `${i.path.join('.')} ${i.message}`.trim()).join('; ');

const places = readMarkdown(placesDir).flatMap(({ file, data }) => {
  const parsed = PlaceSchema.safeParse(data);
  if (!parsed.success) {
    errors.push(`places/${file}: ${issues(parsed.error)}`);
    return [];
  }
  const p = parsed.data;
  if (`${p.slug}.md` !== file) errors.push(`places/${file}: slug "${p.slug}" must match the filename`);
  const park = p.npsCode ? nps[p.npsCode] : undefined;
  return [{ ...p, details: park ? detailsFromNps(p.slug, park) : null }];
});
const placeSlugs = new Set(places.map((p) => p.slug));

const trails = readMarkdown(trailsDir).flatMap(({ file, data }) => {
  const parsed = TrailSchema.safeParse(data);
  if (!parsed.success) {
    errors.push(`trails/${file}: ${issues(parsed.error)}`);
    return [];
  }
  const t = parsed.data;
  if (!placeSlugs.has(t.place)) errors.push(`trails/${file}: unknown place "${t.place}"`);
  if (!t.alltrails && !t.guide) missingLinks.push(file);
  return [{ ...t, slug: basename(file, '.md') }];
});
const trailBySlug = new Map(trails.map((t) => [t.slug, t]));

const ownerResult = ProfileSchema.safeParse(JSON.parse(readFileSync(ownerFile, 'utf8')));
if (!ownerResult.success) errors.push(`owner.json: ${issues(ownerResult.error)}`);
const owner = ownerResult.data;

const visits = new Map(owner?.visits.map((v) => [v.place, v]));
if (owner && visits.size !== owner.visits.length) errors.push('owner.json: a place is listed twice in visits');
for (const v of owner?.visits ?? []) {
  if (!placeSlugs.has(v.place)) errors.push(`owner.json: visit to unknown place "${v.place}"`);
}
const logged = new Set<string>();
for (const h of owner?.hikes ?? []) {
  if (logged.has(h.trail)) errors.push(`owner.json: ${h.trail} is logged twice`);
  logged.add(h.trail);
  const trail = trailBySlug.get(h.trail);
  if (!trail) {
    errors.push(`owner.json: hike on unknown trail "${h.trail}"`);
    continue;
  }
  const visit = visits.get(trail.place);
  if (!visit) errors.push(`owner.json: ${h.trail} has no visit to ${trail.place}`);
  for (const id of h.photos) {
    if (visit && !visit.photos.includes(id)) errors.push(`owner.json: ${h.trail} photo "${id}" is not in ${trail.place}'s photos`);
  }
}

if (errors.length) {
  console.error(`✖ ${errors.length} content error(s):\n  ${errors.join('\n  ')}`);
  process.exit(1);
}

if (missingLinks.length) console.warn(`⚠ ${missingLinks.length} trail(s) have no alltrails or guide link: ${missingLinks.join(', ')}`);

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'content.json'), JSON.stringify({ countries, places, trails, owner }));
console.log(
  `✔ ${places.length} places (${visits.size} visited, ${places.filter((p) => p.details).length} with details), ${trails.length} trails, ${logged.size} hiked`,
);
