/**
 * Logs an outing in content/owner.json, adding the excursion to content/excursions/ if it's new.
 *
 *   npm run outing:new -- --place olympic --name "Hurricane Hill" --miles 3.2 --gain 650 \
 *     --year 2027 --alltrails https://www.alltrails.com/trail/us/washington/hurricane-hill
 *   npm run outing:new -- --place olympic --type tour --name "Hoh Rain Forest tour" --year 2027 --booking <url>
 *
 * --miles and --gain are the listed route. If you did something different, add
 * --my-miles (and --my-gain if you know it).
 * About the excursion: --slug, --type (default hike), --style (default day-hike), --season "summer,fall",
 *   --permit, --hours, --guide <url> (a write-up), --booking <url> (added as a useful link)
 * About your outing: --date 2027-07-04, --partial, --rating, --note "...", --company "..." (the tour company), --company-url <url>
 */
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import matter from 'gray-matter';
import { loadOwner, logOuting, recordVisit, saveOwner, slugify } from './lib/owner';
import { ExcursionSchema } from './lib/schema';
import { loadTips, saveTips } from './lib/tips';

const root = join(import.meta.dirname, '..');

function fail(message: string): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

const str = { type: 'string' } as const;
const { values: v } = parseArgs({
  options: {
    place: str, name: str, slug: str, miles: str, gain: str, year: str, type: str, style: str, date: str, alltrails: str, guide: str, booking: str,
    season: str, permit: str, hours: str, rating: str, note: str, company: str, 'company-url': str, 'my-miles': str, 'my-gain': str,
    partial: { type: 'boolean', default: false },
  },
});
const num = (s: string | undefined) => (s === undefined ? undefined : Number(s));

if (!v.place || !(v.name || v.slug) || !v.year) fail('--place, --name and --year are required');
if (v['company-url'] && !v.company) fail('--company-url needs --company');
if (!existsSync(join(root, 'content/places', `${v.place}.md`))) fail(`no content/places/${v.place}.md`);
const year = Number(v.year);
if (!(Number.isInteger(year) && year >= 1990 && year <= 2100)) fail(`bad --year "${v.year}"`);

const slug = `${v.place}--${v.slug ?? slugify(v.name!)}`;
const excursionFile = join(root, 'content/excursions', `${slug}.md`);

// Check everything before writing anything.
let newExcursion: string | undefined;
if (!existsSync(excursionFile)) {
  const type = v.type ?? 'hike';
  if (!v.name) fail('a new excursion needs --name');
  // JSON strings are valid YAML, so quoting this way is always safe.
  const q = JSON.stringify;
  const front = [
    `name: ${q(v.name)}`,
    `place: ${v.place}`,
    `type: ${type}`,
    type === 'hike' && `style: ${v.style ?? 'day-hike'}`,
    v.miles && `miles: ${num(v.miles)}`,
    v.gain && `gainFt: ${num(v.gain)}`,
    v.hours && `estHours: ${num(v.hours)}`,
    v.permit && `permit: ${q(v.permit)}`,
    v.season && `bestSeason: [${v.season}]`,
    // Drop AllTrails tracking parameters.
    v.alltrails && `alltrails: ${v.alltrails.split('?')[0]}`,
    v.guide && `guide: ${v.guide}`,
  ].filter(Boolean);
  newExcursion = `---\n${front.join('\n')}\n---\n`;
  const parsed = ExcursionSchema.safeParse(matter(newExcursion).data);
  if (!parsed.success) fail(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
}

const owner = loadOwner();
const added = logOuting(owner, slug, year, {
  ...(v.date && { date: v.date }),
  ...(v.partial && { partial: true }),
  ...(v['my-miles'] && { miles: num(v['my-miles']) }),
  ...(v['my-gain'] && { gainFt: num(v['my-gain']) }),
  ...(v.rating && { rating: num(v.rating) }),
  ...(v.note && { notes: v.note }),
  ...(v.company && { company: { name: v.company, ...(v['company-url'] && { url: v['company-url'] }) } }),
});
const visit = recordVisit(owner, v.place, year);
try {
  saveOwner(owner);
} catch (e) {
  fail(`that outing isn't valid: ${(e as Error).message}`);
}
if (newExcursion) {
  if (v.booking) saveTips({ ...loadTips(), [slug]: [{ kind: 'link', category: 'booking', link: { name: 'Tickets', url: v.booking } }] });
  writeFileSync(excursionFile, newExcursion);
  console.log(`✔ Added the excursion content/excursions/${slug}.md`);
}
console.log(added ? `✔ Logged ${slug} (${year})` : `✔ ${slug} (${year}) was already logged, nothing changed`);
if (visit.first) console.log(`  First visit to ${v.place}: ranked last (#${visit.rank}). Edit content/owner.json to move it.`);
