/**
 * Logs a hike in content/owner.json, adding the trail to content/trails/ if it's new.
 * If the hike is already logged, it only adds the year.
 *
 *   npm run hike:new -- --place olympic --name "Hurricane Hill" --miles 3.2 --gain 650 \
 *     --year 2027 --alltrails https://www.alltrails.com/trail/us/washington/hurricane-hill
 *
 * --miles and --gain are the listed route. If you did something different, add
 * --my-miles (and --my-gain if you know it).
 * About the trail: --slug, --type, --season "summer,fall", --permit, --hours, --guide <url>
 * About your hike: --partial, --rating, --note "..."
 */
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import matter from 'gray-matter';
import { loadOwner, logHike, recordVisit, saveOwner, slugify } from './lib/owner';
import { TrailSchema } from './lib/schema';

const root = join(import.meta.dirname, '..');

function fail(message: string): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

const str = { type: 'string' } as const;
const { values: v } = parseArgs({
  options: {
    place: str, name: str, slug: str, miles: str, gain: str, year: str, type: str, alltrails: str, guide: str,
    season: str, permit: str, hours: str, rating: str, note: str, 'my-miles': str, 'my-gain': str,
    partial: { type: 'boolean', default: false },
  },
});
const num = (s: string | undefined) => (s === undefined ? undefined : Number(s));

if (!v.place || !(v.name || v.slug) || !v.year) fail('--place, --name and --year are required');
if (!existsSync(join(root, 'content/places', `${v.place}.md`))) fail(`no content/places/${v.place}.md`);
const year = Number(v.year);
if (!(Number.isInteger(year) && year >= 1990 && year <= 2100)) fail(`bad --year "${v.year}"`);

const slug = `${v.place}--${v.slug ?? slugify(v.name!)}`;
const trailFile = join(root, 'content/trails', `${slug}.md`);

// Check everything before writing anything.
let newTrail: string | undefined;
if (!existsSync(trailFile)) {
  if (!v.name || !v.miles) fail('a new trail needs --name and --miles');
  // JSON strings are valid YAML, so quoting this way is always safe.
  const q = JSON.stringify;
  const front = [
    `name: ${q(v.name)}`,
    `place: ${v.place}`,
    `type: ${v.type ?? 'day-hike'}`,
    `miles: ${num(v.miles)}`,
    v.gain && `gainFt: ${num(v.gain)}`,
    v.hours && `estHours: ${num(v.hours)}`,
    v.permit && `permit: ${q(v.permit)}`,
    v.season && `bestSeason: [${v.season}]`,
    // Drop AllTrails tracking parameters.
    v.alltrails && `alltrails: ${v.alltrails.split('?')[0]}`,
    v.guide && `guide: ${v.guide}`,
  ].filter(Boolean);
  newTrail = `---\n${front.join('\n')}\n---\n`;
  const parsed = TrailSchema.safeParse(matter(newTrail).data);
  if (!parsed.success) fail(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
}

const owner = loadOwner();
const added = logHike(owner, slug, year, {
  ...(v.partial && { partial: true }),
  ...(v['my-miles'] && { miles: num(v['my-miles']) }),
  ...(v['my-gain'] && { gainFt: num(v['my-gain']) }),
  ...(v.rating && { rating: num(v.rating) }),
  ...(v.note && { notes: v.note }),
});
const visit = recordVisit(owner, v.place, year);
try {
  saveOwner(owner);
} catch (e) {
  fail(`that hike isn't valid: ${(e as Error).message}`);
}
if (newTrail) {
  writeFileSync(trailFile, newTrail);
  console.log(`✔ Added the trail content/trails/${slug}.md`);
}
console.log(added ? `✔ Logged ${slug} (${year})` : `✔ ${slug} was already logged: added ${year}, other details unchanged`);
if (visit.first) console.log(`  First visit to ${v.place}: ranked last (#${visit.rank}). Edit content/owner.json to move it.`);
