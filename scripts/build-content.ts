/**
 * Reads the shared places, the backups of what's in storage, and the owner's saved profile from the API, validates them, merges the
 * source snapshots, and writes web/src/generated/content.json. The site joins them (web/src/lib/profile.ts).
 * Also writes the list of places the API knows.
 * Exits non-zero on any invalid content so a bad file can never reach production.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import matter from 'gray-matter';
import type { ZodError } from 'zod';
import { activities, countries, excursionTypes, ExcursionsSchema, PlaceSchema, ProfileSchema, PublicProfileSchema, tipCategories, TipsSchema } from './lib/schema';
import { published } from './lib/excursions';
import { publishedTips } from './lib/tips';
import { countrySlug } from '../web/src/lib/countries';
import { detailsFromDoc, type DocSnapshot } from './lib/doc';
import { detailsFromNps, type NpsPark } from './lib/nps';

const root = join(import.meta.dirname, '..');
const placesDir = join(root, 'content/places');
const excursionsFile = join(root, 'content/excursions.json');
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

/** An excursion's slug starts with its park's, or its country's code when it's outside the parks. */
const placeOf = (excursion: string) => excursion.split('--')[0];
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
const regionsBySlug = new Map(countries.map((c) => [countrySlug(c.code), c.regions]));

// Saved copies of what the API returns, like profile.json.
const excursionsResult = ExcursionsSchema.safeParse(JSON.parse(readFileSync(excursionsFile, 'utf8')));
if (!excursionsResult.success) errors.push(`excursions.json: ${issues(excursionsResult.error)}`);
const excursions = excursionsResult.data ?? {};
for (const [slug, e] of Object.entries(excursions)) {
  const regions = regionsBySlug.get(placeOf(slug));
  if (!regions && !placeSlugs.has(placeOf(slug))) errors.push(`excursions.json: ${slug} is in an unknown place`);
  if (!regions !== !e.regions) errors.push(`excursions.json: ${slug}: regions are needed outside the parks, and only there`);
  for (const r of e.regions ?? []) if (regions && !regions.includes(r)) errors.push(`excursions.json: ${slug}: "${r}" isn't a region of its country`);
  if (e.type === 'hike' && !e.alltrails && !e.guide) missingLinks.push(slug);
}
const unsentExcursions = Object.values(excursions).filter((e) => e.unsent).length;
if (unsentExcursions) console.warn(`⚠ ${unsentExcursions} excursion(s) in excursions.json aren't on the site yet. Run \`npm run storage:import -- --apply\`.`);

const tips = TipsSchema.safeParse(JSON.parse(readFileSync(tipsFile, 'utf8')));
if (!tips.success) errors.push(`tips.json: ${issues(tips.error)}`);
for (const slug of Object.keys(tips.data ?? {})) {
  if (!regionsBySlug.has(slug) && !placeSlugs.has(slug) && !(slug in excursions)) errors.push(`tips.json: unknown country, park or excursion "${slug}"`);
}
const unsentTips = Object.values(tips.data ?? {}).flat().filter((t) => !t.id).length;
if (unsentTips) console.warn(`⚠ ${unsentTips} tip(s) in tips.json aren't on the site yet. Run \`npm run storage:import -- --apply\`.`);

const ownerResult = ProfileSchema.safeParse(JSON.parse(readFileSync(ownerFile, 'utf8')));
if (!ownerResult.success) errors.push(`owner.json: ${issues(ownerResult.error)}`);
const owner = ownerResult.data;

const visits = new Map(owner?.visits.map((v) => [v.place, v]));
if (owner && visits.size !== owner.visits.length) errors.push('owner.json: a place is listed twice in visits');
for (const v of owner?.visits ?? []) {
  if (!placeSlugs.has(v.place)) errors.push(`owner.json: visit to unknown place "${v.place}"`);
}
const logged = new Set<string>();
for (const o of owner?.outings ?? []) {
  const label = `${o.excursion} (${o.date ?? o.year})`;
  if (logged.has(label)) errors.push(`owner.json: ${label} is logged twice`);
  logged.add(label);
  if (!(o.excursion in excursions)) {
    errors.push(`owner.json: outing on unknown excursion "${o.excursion}"`);
    continue;
  }
  // There are no visits outside the parks.
  if (regionsBySlug.has(placeOf(o.excursion))) continue;
  if (!visits.has(placeOf(o.excursion))) errors.push(`owner.json: ${label} has no visit to ${placeOf(o.excursion)}`);
  else if (!visits.get(placeOf(o.excursion))!.years.includes(o.year)) errors.push(`owner.json: ${label} needs ${o.year} in the years of its visit`);
}
const photos = new Map(owner?.photos.map((p) => [p.id, p]));
const outingIds = new Set(owner?.outings.map((o) => o.id));
for (const p of owner?.photos ?? []) {
  if (regionsBySlug.has(p.place) ? !p.outing : !visits.has(p.place)) errors.push(`owner.json: photo ${p.id} is from ${p.place}, which has no visit, and it has no outing`);
  if (p.outing && !outingIds.has(p.outing)) errors.push(`owner.json: photo ${p.id} is on an unknown outing`);
}
for (const v of owner?.visits ?? []) if (v.cover && photos.get(v.cover)?.place !== v.place) errors.push(`owner.json: the cover of ${v.place} isn't one of its photos`);
for (const o of owner?.outings ?? []) if (o.cover && photos.get(o.cover)?.outing !== o.id) errors.push(`owner.json: the cover of ${o.excursion} (${o.year}) isn't one of its photos`);

// What the site shows. The owner's file above is only the source for `npm run storage:import`.
const profile = JSON.parse(readFileSync(profileFile, 'utf8'));
const saved = PublicProfileSchema.safeParse(profile);
if (!saved.success) errors.push(`profile.json: ${issues(saved.error)}`);
for (const v of saved.data?.visits ?? []) if (!placeSlugs.has(v.place)) errors.push(`profile.json: unknown place "${v.place}"`);
for (const o of saved.data?.outings ?? []) if (!(o.excursion in excursions)) errors.push(`profile.json: unknown excursion "${o.excursion}"`);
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
// Only what's in storage: the site replaces this with what the API has, so anything else would show up and then vanish.
writeFileSync(join(outDir, 'content.json'), JSON.stringify({ countries, excursionTypes, activities, tipCategories, places, excursions: published(excursions), tips: publishedTips(tips.data ?? {}), profile }));

const apiPlaces = places.flatMap(({ slug, country, npsCode, details }) =>
  details
    ? [{ slug, country, ...details.location, source: details.source, alertIds: npsCode ? [npsCode] : (doc.parks[slug]?.trackIds ?? []) }]
    : [],
);
mkdirSync(apiOutDir, { recursive: true });
writeFileSync(join(apiOutDir, 'places.json'), JSON.stringify(apiPlaces));
console.log(
  `✔ ${places.length} places (${visits.size} visited, ${places.filter((p) => p.details).length} with details), ${Object.keys(excursions).length} excursions, ${owner?.outings.length} outings`,
);
