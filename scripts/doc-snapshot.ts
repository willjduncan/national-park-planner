/**
 * Fetches every New Zealand park in content/places and writes content/doc/parks.json:
 * pin location, which tracks are inside it (for alerts), and a credited photo.
 * Needs DOC_API_KEY in .env.local or api/src/Api/local.settings.json. Takes about a minute.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import matter from 'gray-matter';
import { commonsCredit, docUrls, type DocSnapshot } from './lib/doc';
import { PlaceSchema } from './lib/schema';

const root = join(import.meta.dirname, '..');
const placesDir = join(root, 'content/places');
const settings = join(root, 'api/src/Api/local.settings.json');

const key: string | undefined =
  process.env.DOC_API_KEY ?? (existsSync(settings) ? JSON.parse(readFileSync(settings, 'utf8')).Values?.DOC_API_KEY : undefined);
if (!key) throw new Error('DOC_API_KEY is not set. Add it to .env.local.');

const places = readdirSync(placesDir)
  .filter((f) => f.startsWith('nz-'))
  .map((f) => PlaceSchema.parse(matter(readFileSync(join(placesDir, f), 'utf8')).data));

async function getJson<T>(url: string, headers: Record<string, string> = {}, tries = 3): Promise<T> {
  const res = await fetch(url, { headers: { 'User-Agent': 'national-park-planner', ...headers } });
  if (res.ok) return (await res.json()) as T;
  if (tries <= 1 || (res.status < 500 && res.status !== 429)) throw new Error(`${res.status} from ${new URL(url).host}${new URL(url).pathname}`);
  await new Promise((r) => setTimeout(r, 1000 * (4 - tries)));
  return getJson(url, headers, tries - 1);
}
const doc = <T>(path: string) => getJson<T>(`${docUrls.api}${path}`, { 'x-api-key': key });

/** Runs a few requests at a time, to go easy on DOC's servers. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i]);
      }
    }),
  );
  return results;
}

// ---- Park outlines, only to find each park's center and extent ----
interface Outline { attributes: { NaPALIS_ID: number }; centroid: { x: number; y: number }; geometry: { rings: [number, number][][] } }
const query = new URLSearchParams({
  where: `NaPALIS_ID IN (${places.map((p) => p.docId).join(',')})`,
  outFields: 'NaPALIS_ID',
  returnCentroid: 'true',
  outSR: '4326', // longitude and latitude, so there is nothing to convert
  maxAllowableOffset: '0.002',
  f: 'json',
});
const { features = [] } = await getJson<{ features?: Outline[] }>(`${docUrls.parkBoundaries}?${query}`);
const outlines = new Map(features.map((f) => [f.attributes.NaPALIS_ID, f]));

// ---- Tracks: ask for details only near a park, since details name the park ----
const margin = 0.02;
const boxes = features.map((f) => {
  const points = f.geometry.rings.flat();
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return [Math.min(...xs) - margin, Math.max(...xs) + margin, Math.min(...ys) - margin, Math.max(...ys) + margin];
});
const tracks = await doc<{ assetId: string; lon: number; lat: number }[]>('/v1/tracks?coordinates=wgs84');
const nearby = tracks.filter((t) => boxes.some(([w, e, s, n]) => t.lon >= w && t.lon <= e && t.lat >= s && t.lat <= n));
// ---- Photos ----
interface CommonsInfo {
  thumburl: string;
  descriptionurl: string;
  extmetadata: Record<string, { value: string } | undefined>;
}
/** Looks all the photos up in one request. */
async function commonsImages(files: string[], width: number): Promise<Map<string, CommonsInfo>> {
  const params = new URLSearchParams({
    action: 'query', prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: String(width), format: 'json', formatversion: '2',
    titles: files.map((f) => `File:${f}`).join('|'),
  });
  const res = await getJson<{ query: { pages: { title: string; imageinfo?: CommonsInfo[] }[] } }>(`https://commons.wikimedia.org/w/api.php?${params}`);
  return new Map(res.query.pages.flatMap((p) => (p.imageinfo ? [[p.title.replace(/^File:/, ''), p.imageinfo[0]]] : [])));
}
/** Drops the tracking parameters Commons adds. */
const cleanUrl = (url: string) => url.split('?')[0];
const plainText = (html: string) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

const files = places.flatMap((p) => p.commonsPhoto ?? []);
const [large, small, details] = await Promise.all([
  commonsImages(files, 1920),
  commonsImages(files, 250),
  mapLimit(nearby, 8, (t) => doc<{ assetId: string; locationArray: string[] | null }>(`/v1/tracks/${t.assetId}/detail`)),
]);

const snapshot: DocSnapshot = { acquired: new Date().toISOString().slice(0, 10), parks: {} };
for (const p of places) {
  const outline = outlines.get(p.docId!);
  if (!outline) throw new Error(`${p.slug}: DOC has no park with ID ${p.docId}`);
  const trackIds = details.filter((t) => t.locationArray?.includes(p.docName!)).map((t) => t.assetId).sort();
  if (!trackIds.length) throw new Error(`${p.slug}: DOC lists no tracks in "${p.docName}". Check docName.`);

  const park: DocSnapshot['parks'][string] = {
    name: p.docName!,
    location: { lat: Number(outline.centroid.y.toFixed(5)), lng: Number(outline.centroid.x.toFixed(5)) },
    trackIds,
  };
  if (p.commonsPhoto) {
    const [image, thumb] = [large.get(p.commonsPhoto), small.get(p.commonsPhoto)];
    if (!image || !thumb) throw new Error(`${p.slug}: Commons has no file "${p.commonsPhoto}"`);
    const meta = image.extmetadata;
    park.image = {
      url: cleanUrl(image.thumburl),
      thumbUrl: cleanUrl(thumb.thumburl),
      alt: p.name,
      title: '',
      credit: commonsCredit(p.commonsPhoto, meta.LicenseShortName?.value ?? '', p.photoCredit ?? plainText(meta.Artist?.value ?? '')),
      creditUrl: image.descriptionurl,
    };
  }
  snapshot.parks[p.slug] = park;
}

mkdirSync(join(root, 'content/doc'), { recursive: true });
writeFileSync(join(root, 'content/doc/parks.json'), `${JSON.stringify(snapshot, null, 2)}\n`);
console.log(`✔ Saved ${places.length} parks and ${new Set(Object.values(snapshot.parks).flatMap((p) => p.trackIds)).size} tracks to content/doc/parks.json`);
