# National Park Planner: build plan

National Park Planner is an adventure-first guide to national parks and beyond. It's for people who want the hard version: summits, long days, backpacking routes, scrambles and permit lotteries. It's built on first-hand notes from 38 parks.

**Positioning:** family-focused sites ask "is this fun for the kids?" This one asks *how hard is it, is it worth it, and what does it take to get it?*

## Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | Vite, React 19, TypeScript, React Router | Matches the portfolio. |
| Map | MapLibre GL with OpenFreeMap tiles | Free, with no API key or token. |
| API | .NET 10 isolated Azure Functions, managed by Static Web Apps | Keeps API keys on the server, and shows C#/.NET work. |
| Hosting | Azure Static Web Apps (Free) | $0, deployed from `main` by GitHub Actions, with built-in sign-in for Phase 3. |
| Content | Markdown and YAML in `content/`, validated at build time | One author, versioned in git, no database needed yet. Phase 3 moves personal data to Azure Storage. |
| Tests | Vitest (web, content pipeline) and xUnit (API) | |

## Repo layout

```
content/
  places/<slug>.md             # shared facts about 64 parks
  excursions.json              # saved copy of the hikes, tours and other excursions, which are edited on the site
  excursion-types.json         # hike, tour, rafting and so on
  tip-categories.json          # getting there, camping and so on
  tips.json                    # saved copy of the useful links and tips, which are edited on the site
  owner.json                   # the owner's visits, ranks, outings, notes and list of photos, a backup of what's in storage
  profile.json                 # saved copy of what the API returns, built into the site
  nps/parks.json               # NPS snapshot, refreshed with npm run nps:snapshot
web/                        # Vite app
api/                        # Azure Functions (.NET 10 isolated)
scripts/
  build-content.ts          # validate content, emit JSON for web
  nps-snapshot.ts           # fetch the parks from the NPS API
  storage-pull.ts           # back up what was changed on the site (npm run backup)
  storage-import.ts         # send hand-written changes to storage, or restore it
staticwebapp.config.json
.github/workflows/          # checks and deploy
```

## Data model

- **Place** (shared):
  - `slug`, `name`, `type`, `npsCode?`, `country`, `regions`, `established`, `acres`, `visitors2024M`
  - `type` is `national-park` for now, and later can be `wilderness`, `state-park`, `peak` or `international`. This keeps the door open beyond national parks.
  - Sequoia and Kings Canyon are separate places that share NPS code `seki`.
- **Excursion** (shared): something anyone could do.
  - `name`, `place`, `type` (from `excursion-types.json`), `estHours?`, `days?`, `permit?`, `bestMonths?`, `alltrails?`, `guide?` (a link to a write-up)
  - Hikes also have `style` (`day-hike | overnight | multi-day | scramble | summit`), `miles` and `gainFt?` for the listed route.
- **Profile** (personal, `owner.json`):
  - Visits: `place`, `rank`, `years`, `hikingRank?`, `notes?`, `cover?` (a photo's ID)
  - Outings, one for each time an excursion was done: `excursion`, `year`, `date?`, `partial?`, `miles?` and `gainFt?` when they differ from the listed route, `rating?`, `notes?`, `cover?`
  - Photos: `id`, `place`, `outing?`, `takenAt?`, `width`, `height`, `originalName?`, `createdAt?`
- `web/src/lib/profile.ts` joins a profile to the shared facts. Every page reads the result through `useData()`.
- **Effort score**: computed as `√(gainFt × 2 × miles)`, the NPS Shenandoah difficulty formula.
  - Bands: <50 Easy, 50–100 Moderate, 100–150 Hard, 150–200 Very hard, 200+ Brutal.
  - The bands can be adjusted once real hikes are in.

The content build fails on invalid content: a personal field in a shared file, an unknown place or excursion, an outing with no visit or whose year isn't on it, a photo on an unknown outing, a cover that isn't one of the park's or outing's photos, or a wrong type. A hike with no AllTrails or guide link is a warning.

## Phase 1: Explore

### Pages
| Route | What |
|---|---|
| `/` | Full-width map of all places with a synced, filterable list. Visited places are highlighted. Clicking a pin or a list row opens the place page. |
| `/places/:slug` | Hero photo, the owner's rank and take, hikes and other outings done here, live conditions, and NPS details (fees, directions, official links). |
| `/hikes` | The core of the site: every hike as photo cards or a table, sortable and filterable by effort, miles, gain, type, permit and month. |
| `/hikes/:slug` | Stats, effort band, notes, photos, AllTrails link, and its place. |
| `/areas/:slug` | Everything in one area outside the parks, such as a national monument. |
| `/excursions/:slug` | The same page for anything that isn't a hike, with the tour company used. |
| `/ranking` | The owner puts the parks they've been to in order, one country at a time. |
| `/about` | Who's behind it, and how difficulty is rated. |

### API (`/api`)
| Endpoint | What |
|---|---|
| `GET /api/conditions/{place}` | Returns `{ place, alerts[], forecast[7], fetchedAt }`. `alerts` is null when they couldn't be loaded.<br>• Alerts come from the NPS or DOC, whose keys stay on the server.<br>• The forecast comes from Open-Meteo, which needs no key.<br>• Cached for 30 minutes in memory, with `Cache-Control` set. |
| `GET /api/health` | Liveness check. |

### Data jobs
- **NPS snapshot.**
  - `npm run nps:snapshot` fetches the parks and writes `content/nps/parks.json`. A weekly GitHub Action is planned.
  - It saves: coordinates, description, images with credits, entrance fees, URLs and directions.
  - It commits only when something changed.
- **Photos.** `npm run backup` copies them from storage into `photos-web/`, which is gitignored. The full-size originals stay in the owner's photo library.
- **Fallback images.** Parks without good photos of your own use NPS images, with credit.

## Phase 2: Plan
- **Trip planner.** Pick places and a starting point, then see the driving route and the time for each leg, with an option to optimize the stop order.
  - Routing uses OpenRouteService through the API, which keeps the key on the server.
- **Itinerary builder.** Day by day: drive days and hike days, pulling in hikes from the database. It can be shared by link, and printed.
- **Permit and lottery calendar**: Half Dome, Mount Whitney, the Enchantments, Angels Landing, and so on.
- **Cost analyzer.** Covers fuel, fees and lodging, and answers *does the America the Beautiful pass pay for itself?*

## Phase 3: Accounts and logging trips from the app

**Goal:** The owner signs in on a phone and logs a trip: parks, hikes and photos. No code, no commits.
**Later, without a rebuild:** other people keep their own lists, and parks go beyond the US, starting with New Zealand.

### Principles
1. **Shared facts and personal history live apart.** Zion's acreage is the same for everyone. Its rank, visits and photos belong to a person.
2. **Everything personal has an owner from day one,** even while there is only one.
3. **The server decides who you are.** The API takes the user from the sign-in, never from the request.
4. **The public site works signed out.** Visitors see the owner's parks and hikes, as they do today.

### Where data lives
| Data | Home | Why |
|---|---|---|
| Parks, countries, categories, NPS snapshot | `content/` in git, built into the site | Changes rarely, reviewed in pull requests, free to serve. Moves to storage when the app can edit it; until then a second copy would only drift |
| Excursions, links and tips | Azure Table Storage, with a saved copy in `content/` built into the site | The owner adds and edits them on the site |
| Visits, outings, ranks, notes, profile | Azure Table Storage | Very cheap, and nearly every read is "one user's records" |
| Photos | Azure Blob Storage, same storage account | Made for files, and out of the repo and the 250 MB site limit |

Move to a SQL database only if features need to query across users, such as leaderboards, friends or search over everyone's trips.

### Splitting today's files
| Today | Shared (git) | Personal (storage) |
|---|---|---|
| `places/<slug>.md` | name, type, country, regions, established, acres, visitors, NPS code | visited, years, rank, hiking rank, notes, photos |
| `hikes/<slug>.md` | became `excursions/<slug>.md`, and now the `Excursions` table: name, place, type, miles, gain, permit, season, link | outings: year, partial, rating, notes, photos, own miles and gain |

- An excursion's miles and gain are the listed route. An outing can override them with what the person did.
- Effort is computed from the outing's numbers when it has them, else the excursion's.
- Someone can add a missing excursion. Only they see it until the owner approves it for everyone.

### Tables
| Table | Partition key | Row key | Columns |
|---|---|---|---|
| `Users` | `userId` | `profile` | handle, displayName, role |
| `UserSettings` | `userId` | `settings` | isPrivate |
| `Handles` | handle | `handle` | userId; keeps handles unique |
| `Identities` | provider | provider's user ID | userId |
| `Visits` | `userId` | placeId | years, rankPosition, notes, coverPhotoId, editedAt |
| `Outings` | `userId` | outing ID | excursionId, year, date, isPartial, miles, gainFt, rating, notes, coverPhotoId, companyName, companyUrl, editedAt |
| `Excursions` | place slug, or a country's code (`us`) outside the parks | excursion slug | name, type, style, route, miles, gainFt, estHours, days, permit, bestMonths, alltrails, guide, area, regions, lat, lng, createdBy, createdAt, editedAt |
| `Tips` | place or excursion slug, or a country's code (`nz`) | tip ID | kind, category, heading, text, linkName, linkUrl, showOn, position, createdBy, createdAt, editedAt |
| `Photos` | `userId` | photo ID | placeId, outingId, takenAt, caption, width, height, originalName, createdAt |

Added if the app can edit them later: `Countries`, `Places` and `ExcursionTypes`. Their keys are today's slugs, so nothing needs converting.

- **Roles and settings are apart.** People can change their settings, never their role. The API checks the role. New people start private.
- **Covers live on the visit or outing,** not on the photo: one photo can be the cover of both, and there can't be two covers by mistake.
- **Photos aren't put in order by hand.** The cover comes first, then oldest to newest.
- **Table Storage doesn't check that IDs exist,** so the import and the API do.
- **Private profiles need a private photo container** before other people join. The `photos` container is public, but can't be listed.
- **`userId` is our own random ID.** Google sign-in later means a custom provider, which turns off the built-in GitHub and Microsoft ones. With `Identities`, an account can be linked to a new provider without moving its data.
- **Rank is a position, not a number.** The number shown is its place in the list, and parks at the same position are tied. The app sends the whole order of one country, and the API changes every row that moved in one transaction, so it's never half saved. Those rows don't get an `editedAt`, which is about years and notes. Like photos, the ranking is only changed on the site, so the backup always copies it.
- **Edits say what they replace.** The app sends what the note said when editing began, and the API answers 409 if it says something else now. ETags cover the moment between its read and its write.
- **Storage has the real copy, and `owner.json` is its backup.** `npm run backup` copies what was added, changed or deleted on the site into it. `storage:import` stops if that hasn't been done, so it can't undo a change or bring back something deleted. Each outing in `owner.json` has its `id` from storage, so one without an `id` is new. `editedAt` marks rows changed in the app. Photos are only ever changed on the site, so the backup copies their whole list, and the image files into `photos-web/`. Into empty storage, the import restores everything.
- **Outings and visits are edited like tips:** the app sends the whole record before and after. No before adds it, and no after deletes it. The page makes up the ID, so sending it twice logs it once.
- **Excursions are edited the same way,** by the owner only. The API refuses to delete one that anyone has an outing on, or that has tips. Its slug is its key, so renaming it keeps the same address. New excursions written by hand in `content/excursions.json` have `unsent: true` until the import adds them.
- **`bestMonths` is months, not seasons,** because summer is December to February in New Zealand, and some countries only have a rainy and a dry season. It's stored as `10,11,12,1,2`, which also allows two separate stretches. Blank means any time of year. `days` is `4` or `3-4`, and longer trips use it instead of `estHours`.
- **An outing always has a visit.** Logging one adds its year to the park, or a new visit ranked last. Deleting it leaves the visit, and its photos stay with the park. A visit can't be deleted while it has outings or photos.

### Excursions, outings and photos
An **excursion** is something anyone could do: a hike, a tour, a rafting trip. An **outing** is one time one person did it. Planning uses excursions, and history uses outings, so "what haven't I done here?" is one minus the other.
- **The type belongs to the excursion.** Hikes are the featured type. New types are one entry in a list.
- **Every outing points to one excursion,** which supplies its name, type and place. Doing it twice makes two outings.
- **Route type is a column on the excursion** (`route`): out-and-back, loop, lollipop or point-to-point. The types come from AllTrails, except lollipop, which AllTrails counts as a loop. A point-to-point distance is one way. Activities that aren't hikes can leave it blank.
- **There's no separate trails table.** Nearly every hike is one trail, so it would hold the same facts twice. If combined routes need it, a `Trails` table could come later, with each excursion listing the trails it uses.
- **A combined route is its own excursion,** such as Four Mile, Panorama and Mist, so distance isn't counted twice.
- **Excursions don't need a park.** Outside the parks, the slug starts with the country's code, as in `us--monument-valley`, and the same code is its partition, and the place of its photos.
  - `regions` lists every state or region it's in, as JSON, because some are in two. It isn't in the slug, so it can be corrected. `area` is the name of where it is, such as Goblin Valley State Park. `lat` and `lng` are its pin. Ones in a park can have a pin too, for planning drives later.
  - Visits and the ranking are only about parks. An outing outside them has no visit, so its photos always belong to the outing, and it can't be deleted until they're moved or deleted.
  - Trips with the same `area` share one pin, one row and a page, and a trip that's alone in its area opens directly. Grouping comes after the filters, so it only counts trips that match. There's no table of areas: the page's address comes from the name, so renaming an area changes it.
  - The map and list show parks by default. "Beyond" and "Everything" add the rest, as rings instead of dots. The choice only appears once a country has something to switch to.
  - The map and list can be narrowed to one activity. That keeps the trips of that kind, and the parks that have one listed.
  - Places that share a name, such as Bridal Veil Falls, get the state added to the second one's slug.
- **A photo is stored once and belongs to an outing,** or to a park when it isn't from one. Nothing keeps a second list of the same photos.
- **Galleries are looked up, not picked by hand.** A park shows its own photos plus those of every outing there. A region shows every outing in it.
- **A photo can be filed under one park and belong to a hike listed in another.** Routeburn starts in Fiordland and ends in Mount Aspiring.
- **Tour companies:** an outing can name the company used, with a link. It belongs to the outing, because the same trip can be done with different companies.
- **Tips:** advice anyone could use, such as shuttles, hut bookings and tide times, belongs to the park or excursion. How it went belongs to the outing, as a **review** with a rating (`notes` in storage).
  - Each row is one of two kinds, shown in two sections. A `link` is something to open, such as a shuttle company, with a short note. A `tip` is something to read, such as a tide warning, and can have a link too. The kind is stored rather than guessed from the link, so advice never lands among the links. Only http and https links are accepted.
  - Categories are in `content/tip-categories.json`, so pages group both kinds under the same names in the same order. "Other" has a heading of its own. If one keeps coming up, add it to the list.
  - One row per tip records who wrote it, so other people could add tips later, and each could be approved, credited or removed. For now, only a user with the `owner` role can edit them.
- **Park tips on excursion pages:** a park's links and tips also show on its excursions. Each is still stored once, on the park, so it's corrected once.
  - The excursion's own come first and stay open. Below them, "For all of Fiordland" has a collapsible section per category, with a count. "Know before you go" starts open, because closures and safety advice go there. A link leads to all of the park's tips, so anything left out is easy to find.
  - Shared ones are edited on the park page. The form's "About" list has the park and its excursions, so a tip can move between them. A move adds it in the new place before removing the old one, so a failure never loses it.
  - Which categories show depends on the activity. The defaults are `showOn` in `content/tip-categories.json`. Hikes are split by `style`, so short walks don't get hut advice: `overnight` and `multi-day` are overnight hikes, and the rest are day hikes.
  - The owner can change this for one tip. `showOn`, a new column on `Tips`, lists the activities it shows on, and is only there when it differs from the defaults. One without it follows the defaults, even when they change. An empty one shows only on the park.
  - **Tips for a whole country** work the same way, one level up. They're stored under its code and edited on its Parks page. Parks show all of them, and excursions show the ones that suit the activity, in a "For all of New Zealand" section below the park's. Its categories all start collapsed, because they apply less closely than the park's own.
  - Not planned: hiding a tip on one excursion, and an admin screen for the defaults.

  | Park tips about | Day hikes, cycling, climbing | Overnight hikes, paddling, rafting | Viewpoints, scenic drives | Tours, boat trips, wildlife, stargazing |
  |---|---|---|---|---|
  | Know before you go | yes | yes | yes | yes |
  | Weather and season | yes | yes | yes | yes |
  | Getting there | yes | yes | yes | yes |
  | Booking and permits | yes | yes | no | no |
  | Camping and huts | no | yes | no | no |
  | Trail notes | yes | yes | no | no |
  | Food and water | yes | yes | no | no |
  | What to bring | yes | yes | no | no |

- **Choosing a cover** stays manual: one for each outing and one for each park.
- **The Hikes page is photo cards,** with the table as a second view for sorting and comparing. An outing without photos shows its park's cover.
- **Moving over (done in `owner.json`):** each hike became an excursion with an outing per year. The owner sorted every photo, and those from no outing stay with the park.

### Sign-in and permissions
- Built-in GitHub sign-in, at `/.auth/login/github`. Free.
- Anyone can sign in, but only a sign-in linked in the `Identities` table can edit, and only its own profile. This replaced the planned `owner` role and invitation: it does the same job, and works for more people later.
- To link one: sign in, copy the ID in the page footer, then run `npm run identity:link -- <ID>` (a dry run until `--apply`).
- `/api/me` and `/api/me/*` require `authenticated` in `staticwebapp.config.json`, and the API checks the sign-in again.
- Opening up later means creating a profile at first sign-in, plus the work listed under "Before other people can join".
- Edits use PUT, which browsers don't let another site send. That covers photo uploads too.

### API
| Endpoint | What |
|---|---|
| `GET /api/users/{handle}` | A public profile with its visits, outings and photos. Cached for a minute. A private profile gets the same 404 as an unknown one. The site loads the owner's by default. |
| `GET /api/me` | The signed-in person's own profile, never cached. 401 when signed out, and 403 with the sign-in ID when it isn't linked. |
| `PUT /api/me/visits/{place}` | Add, change or delete a visit: its years and notes. |
| `PUT /api/me/ranking/{country}` | Put every visited park in one country in a new order. Parks that are tied share a group. |
| `PUT /api/me/outings/{id}` | Log, change or delete an outing. |
| `GET /api/tips` | Every tip and useful link. Cached for a minute, except for someone signed in. |
| `PUT /api/tips/{slug}/{id}` | Add, change or remove one tip. Owner only. The page makes up the ID of a new one, so sending it twice adds it once. |
| `PUT /api/me/photos/{id}/file?place=&outing=&takenAt=&name=` | Upload one photo, to an outing or a park. The body is the image. The page makes up the ID, so sending it twice adds it once. |
| `PUT /api/me/photos/{id}` | Move a photo to another outing or park, or delete it. It stops being the cover of anything it leaves. |
| `PUT /api/me/outings/{id}/cover`, `PUT /api/me/visits/{place}/cover` | Choose the cover, or none. |

Storage sits behind an interface (`IProfileStore`), like the NPS client, so tests don't need Azure and SQL could replace it.

### Photos
1. The browser reads the capture time, shrinks the photo to 1600 px and uploads only that copy, so the location never leaves the phone. That stays far below the 30 MB request limit and works on slow connections. If the phone doesn't pass on the capture time, it uses the outing's date, or asks. Two are sent at a time, and any that fail can be tried again.
2. The API decodes it with SkiaSharp and writes new 480, 1024 and 1600 px WebP files. The publish step leaves out the platforms SkiaSharp supports but Azure doesn't use, which takes the API from 480 MB to 49. Re-encoding drops all metadata, including GPS, and rejects files that aren't images. Safari can't be relied on to make WebP files, so the browser doesn't. The files are saved before the row, so no row points to a missing file.
3. Blobs are named `<userId>/<photoId>-<width>` with random photo IDs, and served with long cache times.

### Excursion links
The site can't use Claude's AllTrails connector, so the form offers existing trails in that park first. For a new one, paste the AllTrails link and type the miles and gain. Only `https://www.alltrails.com/trail/...` links are accepted there. `/log-trip` stays useful for looking links up.

### Screens
- **Log a trip:** pick a park, add years, add hikes, add photos, save. Designed for a phone first.
- **Edit in place** on park and hike pages when signed in.
- **Rank parks** by dragging, or with buttons that also work from a keyboard. Nothing is saved until Save, so a slip on a phone does no harm.

### Beyond the US
**First: Tongariro, New Zealand.** One park from data to screen, then storage (step 4), then hikes and photos for the other 12 parks. Those waited because the photos took up about 150 MB of the site's 250 MB limit. They are now only in Blob Storage, and the site is about 2 MB.

- **Countries** live in one list, `content/countries.json`: name, regions, units and map shortcuts. The build rejects a region that isn't on its country's list. It's plain data, so it can be loaded into the database later.
- **Slugs:** US ones stay as they are. Others get a prefix, such as `nz-tongariro`, so names never clash.
- **One shape for every source.** Each source (NPS, DOC, Wikidata) has an adapter in `scripts/lib` that converts its data to `PlaceDetails`. Pages never see a source's own format. Snapshots are committed, so the site doesn't depend on a source being up.
- **Country switch** in the top bar. It changes the list, map, region filter, counts and ranking. Each country has its own ranking. The map keeps the same style, pins and hover.
- **Conditions** are looked up by place slug, with an alert provider per source. A place without one shows weather only.
- **Units:** distances are stored in miles and feet. Pages show the units of the park's country. A reader setting can come later.

**New Zealand sources** (checked December 2026)
| Need | Source |
|---|---|
| Boundaries and area | DOC Public Conservation Land. No key, returns WGS84 with `outSR=4326`. Simplified outlines for all 13 parks are about 400 KB. |
| Tracks and track alerts | DOC API (`/v1/tracks`). Needs `DOC_API_KEY`, kept on the server. Names each track's park, distance, time and difficulty, but no gain. |
| Huts and campsites | DOC API. Needs separate subscriptions. Not used yet. |
| Photos | The owner's own first, then Wikimedia Commons with a credit for each |

- DOC data is CC BY 4.0. Credit "Crown Copyright: Department of Conservation Te Papa Atawhai [year]", with the date it was acquired and a note that it may be out of date. Check the DOC API's own terms.
- DOC said some service URLs would change from April 2026, so they are all in `scripts/lib/doc.ts`.
- Wikidata has all 13 parks, but some areas are wrong and it includes Te Urewera, which is no longer a national park. Use DOC for the list and areas.

**Pull requests**
1. **Shared shape (done).** Countries list, and US parks moved to `PlaceDetails`. Nothing looks different.
2. **Tongariro and the country switch (done).** Conditions by place slug, all 13 parks on the list and map, and Tongariro with its hike and photos. The other 12 have a credited Wikimedia photo until the owner's own can be added.

### Costs and backups
- Table and blob storage are pay as you go. With one user and a few hundred photos, expect well under $1 a month. Set a budget alert.
- The storage connection string is an app setting, because the free plan's API can't use managed identity or Key Vault.
- Turn on blob soft delete. A script exports all tables to JSON, run before each migration and monthly.

### Before other people can join
Not built now, but nothing above blocks it:
- Private profiles, including photos that aren't publicly readable
- Account deletion and data export
- Photo and storage limits per user, and rate limits
- A way to report and remove content, plus a privacy policy
- Google sign-in (needs the Standard plan)
- Pages at `/u/{handle}`

### Build order
Each step is its own pull request, and the live site keeps working throughout.
1. **Split the content (done).** Shared places and trails on one side, and the owner's history in one `content/owner.json` on the other. Pages read both through one profile layer. Nothing looks different.
2. **Add country and regions (done)** to places. They replace `states`. Slugs outside the US must start with the country code.
3. **Tongariro (done)**, as described under Beyond the US.
4. **Excursions and outings (done)**, in `content/`. Then **storage (done)**: `npm run storage:import` copies `owner.json` and the photos, then reads them back and compares. **Read API (done):** `GET /api/users/{handle}`. **The site reads it (done):** it opens with `content/profile.json`, a saved copy, then shows anything newer from the API. Photos come from Blob Storage.
5. **Outings on the site.** Photo cards on the Hikes page, a page for every outing, and tour companies (done). Outings outside the parks (done). Still to do: filtering the map by activity, Australia, and galleries by park and region.
6. **Sign-in and editing.**
   1. Sign-in, notes and ratings (done).
   2. Useful links and tips (done). `storage:import` adds the ones in `content/tips.json` that have no `id` yet, and never changes one that's already in storage.
   3. Logging, editing and deleting outings and visits (done).
   4. Park tips on excursion pages, chosen by activity (done), and country tips on both (done).
   5. Adding and editing excursions, which moved to storage, with a route type (done).
   6. Ranking (done).
7. **Photo upload** from the app.
   1. Back up photos from storage, with the image files, and remove `photos:add`, `photos` and `outing:new` (done).
   2. Upload, move and delete photos, and choose covers (done).
8. **Photos for the other New Zealand parks**, then **open it up** to other people.

### Decided
- **First load:** the site ships with a saved copy of the owner's profile (`content/profile.json`, from `npm run profile:snapshot`), so pages appear instantly and still work if the API is down. The API then supplies anything newer.
- **Captions** aren't editable yet. No photo has one.

## Later
- **Trip reports**: markdown posts tagged by place and hike, so they show up on those pages.
- **Shareable itineraries** from the Phase 2 planner, stored per user.
- Peaks and wilderness areas.

## Milestones
- [x] **Scaffold**, **Places**, **Map**, **Hikes**, **Conditions API**, **Photos**
- [x] **Deploy** to Azure Static Web Apps (December 2026)
- [ ] **Phase 3**, in the build order above
- [ ] **Phase 2** planning tools
- [ ] Weekly NPS snapshot action (run by hand with `npm run nps:snapshot` for now)

## Inputs needed from the owner
- [x] A storage account in the same Azure subscription as the site (step 4)
- [x] Anonymous blob access allowed on it, and blob soft delete turned on
- [x] A handle for the public profile: `willduncan`
- [x] A backup of the original photos: they're in the owner's iCloud Photos, so `photos-src/` can go
- [x] Indiana Dunes visit year
- [ ] The `hikingRank` column (optional)
