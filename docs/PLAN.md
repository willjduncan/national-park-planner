# National Park Planner: build plan

National Park Planner is an adventure-first guide to national parks and beyond. It's for people who want the hard version: summits, long days, backpacking routes, scrambles and permit lotteries. It's built on first-hand notes from 38 parks.

**Positioning:** family-focused sites ask "is this fun for the kids?" This one asks *how hard is it, is it worth it, and what does it take to get it?*

## Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | Vite, React 19, TypeScript, React Router | Matches the portfolio. |
| Map | MapLibre GL with OpenFreeMap tiles | Free, with no API key or token. |
| API | .NET 10 isolated Azure Functions, managed by Static Web Apps | Keeps API keys on the server, and shows C#/.NET work. |
| Hosting | Azure Static Web Apps (Free) | $0, with a preview URL for every pull request and built-in sign-in for Phase 3. |
| Content | Markdown and YAML in `content/`, validated at build time | One author, versioned in git, no database needed yet. |
| Tests | Vitest (web, content pipeline) and xUnit (API) | |

## Repo layout

```
content/
  places/<slug>.md          # 63 parks, generated from Will's Rankings.xlsx
  hikes/<place>--<hike>.md  # one file per hike (see _TEMPLATE.md)
  nps/parks.json            # NPS snapshot, refreshed by a GitHub Action
web/                        # Vite app
api/                        # Azure Functions (.NET 10 isolated)
scripts/
  build-content.ts          # validate content, compute effort, emit JSON for web
  nps-snapshot.ts           # fetch 63 parks from the NPS API
  photos.ts                 # resize, strip metadata, emit WebP
staticwebapp.config.json
.github/workflows/          # CI, NPS snapshot, deploy
```

## Data model

- **Place**:
  - `slug`, `name`, `type`, `npsCode?`, `states`
  - `established`, `acres`
  - `visited`, `rank`, `hikingRank`, `yearsVisited`, `photos`
  - The markdown body holds the notes.
  - `type` is `national-park` for now, and later can be `wilderness`, `state-park`, `peak` or `international`. This keeps the door open beyond national parks.
  - Sequoia and Kings Canyon are separate places that share NPS code `seki`.
- **Hike**:
  - `name`, `place`, `type` (`day-hike | overnight | multi-day | scramble | summit`)
  - `miles`, `gainFt`, `estHours?`, `permit?`, `bestSeason?`
  - `alltrails` (or `guide`), `partial?`, `completed?`, `myRating?`, `photos`
  - The markdown body holds the notes.
- **Effort score**: computed as `√(gainFt × 2 × miles)`, the NPS Shenandoah difficulty formula.
  - Bands: <50 Easy, 50–100 Moderate, 100–150 Hard, 150–200 Very hard, 200+ Brutal.
  - The bands can be adjusted once real hikes are in.

The content build fails on invalid content: an unknown place slug, a hike photo that isn't in its park, or a wrong type. A completed hike with no AllTrails or guide link is a warning.

## Phase 1: Explore

### Pages
| Route | What |
|---|---|
| `/` | Full-width map of all places with a synced, filterable list. Visited places are highlighted. Clicking a pin or a list row opens the place page. |
| `/places/:slug` | Hero photo, Will's rank and take, hikes done here (with effort and AllTrails links), live conditions, and NPS details (fees, directions, official links). |
| `/hikes` | The core of the site: every hike, sortable and filterable by effort, miles, gain, type, permit and season. |
| `/hikes/:slug` | Stats, effort band, notes, photos, AllTrails link, and its place. |
| `/lists` | Editable lists (Visited, Want to go, ranked bucket list) with drag to reorder. Saved in localStorage for now and synced in Phase 3. |
| `/about` | Who's behind it, and how difficulty is rated. |

### API (`/api`)
| Endpoint | What |
|---|---|
| `GET /api/conditions/{npsCode}` | Returns `{ alerts[], closures[], forecast[7], fetchedAt }`.<br>• Alerts and closures come from the NPS API, which needs a key kept on the server.<br>• The forecast comes from Open-Meteo, which needs no key.<br>• Cached for 30 minutes in memory, with `Cache-Control` set. |
| `GET /api/health` | Liveness check. |

### Data jobs
- **NPS snapshot.**
  - A weekly GitHub Action plus a manual trigger fetches the 63 parks and writes `content/nps/parks.json`.
  - It saves: coordinates, description, images with credits, entrance fees, URLs and directions.
  - It commits only when something changed.
- **Photos.**
  - Exports go into `photos-src/<slug>/`, which is gitignored.
  - `scripts/photos.ts` produces WebP images at 3 widths. It **removes EXIF and GPS data** and writes the photo list into the place file.
  - Start by committing the optimized images, at roughly 150–250 KB each.
  - Move them to Azure Blob Storage if the repo grows past about 200 MB.
- **Fallback images.** Parks without good photos of your own use NPS images, with credit.

## Phase 2: Plan
- **Trip planner.** Pick places and a starting point, then see the driving route and the time for each leg, with an option to optimize the stop order.
  - Routing uses OpenRouteService through the API, which keeps the key on the server.
- **Itinerary builder.** Day by day: drive days and hike days, pulling in hikes from the database. It can be shared by link, and printed.
- **Permit and lottery calendar**: Half Dome, Mount Whitney, the Enchantments, Angels Landing, and so on.
- **Cost analyzer.** Covers fuel, fees and lodging, and answers *does the America the Beautiful pass pay for itself?*

## Phase 3: Accounts and trip reports
- Built-in Static Web Apps sign-in (GitHub or Microsoft). Lists and trips are stored per user (Azure Table Storage), with shareable itineraries.
- **Log trips from the app** (next iteration; Will only). Sign in, then from the site itself:
  - Add or edit a hike: name, stats, AllTrails link, partially completed, notes.
  - Mark a park visited, add the year and set its rank.
  - Upload photos from a phone or laptop, with metadata (including GPS) stripped before anything is stored.
  - To decide: where edits are saved (commits to this repo, or a database and blob storage), and how trail links are found, since the site can't use the AllTrails connector.
  - Until then, `/log-trip` and the `hike:new` and `photos:add` commands do this.
- **Trip reports**: markdown blog posts tagged by place and hike, so they show up on those pages.
- More places beyond national parks: international destinations from the Destinations sheet, peaks and wilderness areas.

## Milestones
1. **Scaffold.** `web/`, `api/`, the content pipeline, and CI (lint, typecheck, test, build).
2. **Places.** The list and place pages from the content plus the NPS snapshot.
3. **Map.** MapLibre pins, the synced list and filters.
4. **Hikes.** The schema, effort score, hike index and pages, with the first hikes imported from your trip plans.
5. **Conditions API.** The Functions endpoint with tests.
6. **Photos.** The pipeline, and photos for the first batch of parks.
7. **Lists.** Local, editable and reorderable.
8. **Deploy.** Azure Static Web Apps, then update the portfolio card with the live link.

## Inputs needed from Will
- [ ] **NPS API key.** Free from nps.gov/subjects/developer. (The old repos' NPS and OpenWeather keys are public on GitHub, so regenerate them.)
- [ ] **Azure account.** Sign up with your personal Microsoft account and set a $1 budget alert.
- [ ] **Trip plans.** Exported from Pages as plain text, kept *outside* this repo.
- [ ] **Photos.** Apple Photos exports into `photos-src/<slug>/`.
- [ ] Indiana Dunes visit year; the `hikingRank` column (optional).
