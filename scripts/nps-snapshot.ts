/**
 * Fetches every park referenced by content/places from the NPS API and writes
 * content/nps/parks.json. Needs NPS_API_KEY (in .env.local locally, a repo secret in CI).
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import matter from 'gray-matter';
import type { NpsPark } from './lib/nps';

const key = process.env.NPS_API_KEY;
if (!key) {
  console.error('✖ NPS_API_KEY is not set. Add it to .env.local.');
  process.exit(1);
}

const root = join(import.meta.dirname, '..');
const placesDir = join(root, 'content/places');

const codes = [
  ...new Set(
    readdirSync(placesDir)
      .filter((f) => f.endsWith('.md'))
      .map((f) => matter(readFileSync(join(placesDir, f), 'utf8')).data.npsCode as string | undefined)
      .filter((c): c is string => Boolean(c)),
  ),
].sort();

const url = `https://developer.nps.gov/api/v1/parks?parkCode=${codes.join(',')}&limit=${codes.length}`;
// The key goes in a header, not the URL, so it never shows up in logs.
const res = await fetch(url, { headers: { 'X-Api-Key': key } });
if (!res.ok) {
  console.error(`✖ NPS API ${res.status} ${res.statusText}`);
  process.exit(1);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { data } = (await res.json()) as { data: any[] };

const parks: Record<string, NpsPark> = {};
for (const p of data) {
  parks[p.parkCode] = {
    parkCode: p.parkCode,
    fullName: p.fullName,
    description: p.description,
    latitude: Number(p.latitude),
    longitude: Number(p.longitude),
    url: p.url,
    directionsUrl: p.directionsUrl,
    weatherInfo: p.weatherInfo,
    states: p.states,
    entranceFees: (p.entranceFees ?? []).map((f: NpsPark['entranceFees'][number]) => ({
      title: f.title,
      cost: f.cost,
      description: f.description,
    })),
    images: (p.images ?? []).slice(0, 6).map((i: NpsPark['images'][number]) => ({
      url: i.url,
      altText: i.altText,
      title: i.title,
      credit: i.credit,
    })),
  };
}

const missing = codes.filter((c) => !parks[c]);
if (missing.length) {
  console.error(`✖ NPS API returned nothing for: ${missing.join(', ')}`);
  process.exit(1);
}

const sorted = Object.fromEntries(Object.entries(parks).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(join(root, 'content/nps/parks.json'), JSON.stringify(sorted, null, 2) + '\n');
console.log(`✔ Saved ${Object.keys(sorted).length} parks to content/nps/parks.json`);
