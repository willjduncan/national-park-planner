/**
 * Reads the shared places and excursions, the owner's history and its saved copy from the API, validates them, merges the
 * source snapshots, and writes web/src/generated/content.json. The site joins them (web/src/lib/profile.ts).
 * Also writes the lists of places and excursions the API knows.
 * Exits non-zero on any invalid content so a bad file can never reach production.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import matter from 'gray-matter';
import type { ZodError } from 'zod';
import { activities, countries, excursionTypes, ExcursionSchema, photoRef, PlaceSchema, ProfileSchema, PublicProfileSchema, tipCategories, TipsSchema } from './lib/schema';
import { addIds } from './lib/tips';
import { detailsFromDoc, type DocSnapshot } from './lib/doc';
import { detailsFromNps, type NpsPark } from './lib/nps';

const root = join(import.meta.dirname, '..');
const placesDir = join(root, 'content/places');
const excursionsDir = join(root, 'content/excursions');
const ownerFile = join(root, 'content/owner.json');
const tipsFile = join(root, 'content/tips.json');
const profileFile = join(root, 'content/profile.json');
const npsFile = join(root, 'content/nps/parks.json');
const docFile = join(root, 'content/doc/parks.json');
const outDir = join(root, 'web/src/generated');
const apiOutDir = join(root, 'api/src/Api/Generated');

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

const doc: DocSnapshot = existsSync(docFile) ? JSON.parse(readFileSync(docFile, 'utf8')) : { acquired: '', parks: {} };

const issues = (e: ZodError) => e.issues.map((i) => `${i.path.join('.')} ${i.message}`.trim()).join('; ');

const places = readMarkdown(placesDir).flatMap(({ file, data }) => {
  const parsed = PlaceSchema.safeParse(data);
  if (!parsed.success) {
    errors.push(`places/${file}: ${issues(parsed.error)}`);
    return [];
  }
  const p = parsed.data;
  if (`${p.slug}.md` !== file) errors.push(`places/${file}: slug "${p.slug}" must match the filename`);
  const usPark = p.npsCode ? nps[p.npsCode] : undefined;
  const nzPark = doc.parks[p.slug];
  if (p.country === 'NZ' && !nzPark) errors.push(`places/${file}: not in content/doc/parks.json. Run \`npm run doc:snapshot\`.`);
  const details = usPark ? detailsFromNps(p.slug, usPark) : nzPark ? detailsFromDoc(nzPark, doc.acquired, p.website) : null;
  return [{ ...p, details }];
});
const placeSlugs = new Set(places.map((p) => p.slug));

const excursions = readMarkdown(excursionsDir).flatMap(({ file, data }) => {
  const parsed = ExcursionSchema.safeParse(data);
  if (!parsed.success) {
    errors.push(`excursions/${file}: ${issues(parsed.error)}`);
    return [];
  }
  const e = parsed.data;
  if (!placeSlugs.has(e.place)) errors.push(`excursions/${file}: unknown place "${e.place}"`);
  if (e.type === 'hike' && !e.alltrails && !e.guide) missingLinks.push(file);
  return [{ ...e, slug: basename(file, '.md') }];
});
const excursionBySlug = new Map(excursions.map((e) => [e.slug, e]));

// A saved copy of what the API returns, like profile.json.
const tips = TipsSchema.safeParse(JSON.parse(readFileSync(tipsFile, 'utf8')));
if (!tips.success) errors.push(`tips.json: ${issues(tips.error)}`);
for (const slug of Object.keys(tips.data ?? {})) {
  if (!placeSlugs.has(slug) && !excursionBySlug.has(slug)) errors.push(`tips.json: unknown park or excursion "${slug}"`);
}
const unsent = addIds(tips.data ?? {}, randomUUID);
if (unsent.added.length) console.warn(`⚠ ${unsent.added.length} tip(s) in tips.json aren't on the site yet. Run \`npm run storage:import -- --apply\`.`);

const ownerResult = ProfileSchema.safeParse(JSON.parse(readFileSync(ownerFile, 'utf8')));
if (!ownerResult.success) errors.push(`owner.json: ${issues(ownerResult.error)}`);
const owner = ownerResult.data;

const visits = new Map(owner?.visits.map((v) => [v.place, v]));
if (owner && visits.size !== owner.visits.length) errors.push('owner.json: a place is listed twice in visits');
for (const v of owner?.visits ?? []) {
  if (!placeSlugs.has(v.place)) errors.push(`owner.json: visit to unknown place "${v.place}"`);
}
const logged = new Set<string>();
/** Which outing each photo belongs to. A photo belongs to one at most. */
const photoOuting = new Map<string, string>();
for (const o of owner?.outings ?? []) {
  const label = `${o.excursion} (${o.date ?? o.year})`;
  if (logged.has(label)) errors.push(`owner.json: ${label} is logged twice`);
  logged.add(label);
  const excursion = excursionBySlug.get(o.excursion);
  if (!excursion) {
    errors.push(`owner.json: outing on unknown excursion "${o.excursion}"`);
    continue;
  }
  const visit = visits.get(excursion.place);
  if (!visit) errors.push(`owner.json: ${label} has no visit to ${excursion.place}`);
  for (const id of o.photos) {
    const key = photoRef(o.excursion, id);
    const [place, photo] = key.split('/');
    if (!visits.get(place)?.photos.includes(photo)) errors.push(`owner.json: ${label} photo "${photo}" is not in ${place}'s photos`);
    if (photoOuting.has(key)) errors.push(`owner.json: photo "${key}" is on both ${photoOuting.get(key)} and ${label}`);
    photoOuting.set(key, label);
  }
}

// What the site shows. The owner's file above is only the source for `npm run storage:import`.
const profile = JSON.parse(readFileSync(profileFile, 'utf8'));
const saved = PublicProfileSchema.safeParse(profile);
if (!saved.success) errors.push(`profile.json: ${issues(saved.error)}`);
for (const v of saved.data?.visits ?? []) if (!placeSlugs.has(v.place)) errors.push(`profile.json: unknown place "${v.place}"`);
for (const o of saved.data?.outings ?? []) if (!excursionBySlug.has(o.excursion)) errors.push(`profile.json: unknown excursion "${o.excursion}"`);
const outingKeys = (outings: { excursion: string; year: number }[] = []) => outings.map((o) => `${o.excursion} ${o.year}`).sort().join();
if (saved.data && owner && (saved.data.visits.length !== owner.visits.length || outingKeys(saved.data.outings) !== outingKeys(owner.outings))) {
  console.warn('⚠ owner.json has changes the site doesn\'t show yet. Run `npm run storage:import -- --apply`, then `npm run profile:snapshot`.');
}

if (errors.length) {
  console.error(`✖ ${errors.length} content error(s):\n  ${errors.join('\n  ')}`);
  process.exit(1);
}

if (missingLinks.length) console.warn(`⚠ ${missingLinks.length} hike(s) have no alltrails or guide link: ${missingLinks.join(', ')}`);

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'content.json'), JSON.stringify({ countries, excursionTypes, activities, tipCategories, places, excursions, tips: unsent.tips, profile }));

const apiPlaces = places.flatMap(({ slug, country, npsCode, details }) =>
  details
    ? [{ slug, country, ...details.location, source: details.source, alertIds: npsCode ? [npsCode] : (doc.parks[slug]?.trackIds ?? []) }]
    : [],
);
mkdirSync(apiOutDir, { recursive: true });
writeFileSync(join(apiOutDir, 'places.json'), JSON.stringify(apiPlaces));
writeFileSync(join(apiOutDir, 'excursions.json'), JSON.stringify(excursions.map((e) => e.slug)));
console.log(
  `✔ ${places.length} places (${visits.size} visited, ${places.filter((p) => p.details).length} with details), ${excursions.length} excursions, ${owner?.outings.length} outings`,
);
