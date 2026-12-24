/**
 * Logs a hike: writes content/hikes/<place>--<slug>.md and records the visit on the place.
 * If the hike already exists, it only adds the year.
 *
 *   npm run hike:new -- --place olympic --name "Hurricane Hill" --miles 3.2 --gain 650 \
 *     --year 2027 --alltrails https://www.alltrails.com/trail/us/washington/hurricane-hill
 *
 * Optional: --slug, --type, --season "summer,fall", --permit, --hours, --rating, --guide <url>,
 *           --partial, --note "..."
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import matter from 'gray-matter';
import { getList, recordVisit, setKey, slugify } from './lib/frontmatter';
import { HikeSchema } from './lib/schema';

const root = join(import.meta.dirname, '..');
const placesDir = join(root, 'content/places');

function fail(message: string): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

const str = { type: 'string' } as const;
const { values: v } = parseArgs({
  options: {
    place: str, name: str, slug: str, miles: str, gain: str, year: str, type: str, alltrails: str, guide: str,
    season: str, permit: str, hours: str, rating: str, note: str, partial: { type: 'boolean', default: false },
  },
});

if (!v.place || !(v.name || v.slug)) fail('--place and --name are required');
const placeFile = join(placesDir, `${v.place}.md`);
if (!existsSync(placeFile)) fail(`no content/places/${v.place}.md`);
const year = v.year === undefined ? undefined : Number(v.year);
if (year !== undefined && !(Number.isInteger(year) && year >= 1990 && year <= 2100)) fail(`bad --year "${v.year}"`);

const slug = `${v.place}--${v.slug ?? slugify(v.name!)}`;
const hikeFile = join(root, 'content/hikes', `${slug}.md`);

if (existsSync(hikeFile)) {
  if (year === undefined) fail(`content/hikes/${slug}.md already exists; pass --year to log it again`);
  const md = readFileSync(hikeFile, 'utf8');
  const years = [...new Set([...getList(md, 'completed').map(Number), year])].sort((a, b) => a - b);
  writeFileSync(hikeFile, setKey(md, 'completed', `[${years.join(', ')}]`, 'photos'));
  console.log(`✔ ${slug} already existed: completed is now ${years.join(', ')}. Other options were ignored.`);
} else {
  if (!v.name || !v.miles) fail('a new hike needs --name and --miles');
  // JSON strings are valid YAML, so quoting this way is always safe.
  const q = JSON.stringify;
  const front = [
    `name: ${q(v.name)}`,
    `place: ${v.place}`,
    `type: ${v.type ?? 'day-hike'}`,
    `miles: ${Number(v.miles)}`,
    v.gain && `gainFt: ${Number(v.gain)}`,
    v.hours && `estHours: ${Number(v.hours)}`,
    v.permit && `permit: ${q(v.permit)}`,
    v.season && `bestSeason: [${v.season}]`,
    // Drop AllTrails tracking parameters.
    v.alltrails && `alltrails: ${v.alltrails.split('?')[0]}`,
    v.guide && `guide: ${v.guide}`,
    v.partial && 'partial: true',
    year && `completed: [${year}]`,
    v.rating && `myRating: ${Number(v.rating)}`,
    'photos: []',
  ].filter(Boolean);
  const md = `---\n${front.join('\n')}\n---\n${v.note ? `\n${v.note}\n` : ''}`;
  const parsed = HikeSchema.safeParse(matter(md).data);
  if (!parsed.success) fail(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  writeFileSync(hikeFile, md);
  console.log(`✔ Wrote content/hikes/${slug}.md`);
}

if (year !== undefined) {
  const md = readFileSync(placeFile, 'utf8');
  const lastRank = Math.max(
    0,
    ...readdirSync(placesDir).map((f) => Number(readFileSync(join(placesDir, f), 'utf8').match(/^rank: (\d+)/m)?.[1] ?? 0)),
  );
  const next = recordVisit(md, year, lastRank);
  if (next !== md) {
    writeFileSync(placeFile, next);
    console.log(`✔ Recorded the ${year} visit in content/places/${v.place}.md`);
    if (!/^rank:/m.test(md)) console.log(`  First visit: ranked last (#${lastRank + 1}). Edit the rank: lines to move it.`);
  }
}
