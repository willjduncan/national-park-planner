# National Park Planner

An adventure-first guide to national parks and beyond: hard hikes, long days, and first-hand notes from 38 US parks and all 13 in New Zealand.

**Status:** rebuilding from scratch. See [docs/PLAN.md](docs/PLAN.md).

## Content
Shared facts, the same for everyone:
- `content/places/`: one file per place.
- `content/countries.json`: countries, with their regions, units and map shortcuts.
- `content/nps/` and `content/doc/`: saved data from the US National Park Service and New Zealand's Department of Conservation (DOC). Refresh with `npm run nps:snapshot` and `npm run doc:snapshot`.
- `content/tips.json`: useful links (shuttles, hut bookings) and tips (tide times, what to bring) for countries, parks and excursions. Edited on the site, so this is a saved copy. A park's also show on its hikes and other excursions, and a country's (under its code, `nz`) on both. The categories, and which activities show each one, are in `content/tip-categories.json`.
- `content/excursions.json`: every hike, tour or other thing to do, with the listed distance, gain and route type. Edited on the site, so this is a saved copy. The kinds are in `content/excursion-types.json`.

My own history:
- `content/owner.json`: my visits, ranks, outings (each time I did an excursion), notes and the list of my photos. A backup of what's in Azure Storage, which the site reads through its API.
- `content/profile.json`: a saved copy of what the API returns, built into the site so pages open instantly and work if the API is down. Don't edit it by hand.

## Editing on the site
Sign in with GitHub from the link at the bottom of any page. You can then log an outing from the Hikes page, a park or a hike, and edit or delete it later. You can also put the parks in order ("Change the ranking" on the Parks page), and edit your take on a park, the years you went, and the useful links and tips on a park or hike. The first outing in a park adds your visit, ranked last. If a hike isn't listed yet, choose "Not listed? Add it" when logging it. For something outside the national parks, choose that in place of a park, then the states it's in, and put a pin on the map. Its distance, route type, links and other facts can be edited on its page. A link has a short note, and a tip can have a link. Both are grouped by category, such as Getting there or Camping and huts. Edits go live without a commit. Azure runs the sign-in, so it only works on the deployed site, not with `npm run dev`.

Only a linked account can edit. To link one, sign in, copy the ID shown at the bottom of the page, and run `npm run identity:link -- <ID>` (a dry run until you add `--apply`).

To back up what you've edited, run `npm run backup` and commit the changes in `content/`. It also updates the copy that's built into the site, and copies the photos to `photos-web/`, which isn't in git.

## Adding a trip
Log it on the site. For several outings at once, run `/log-trip` in Claude Code and say where you went and which hikes you did. It finds the AllTrails links and adds everything to `content/`.

To add photos, sign in on the site and use "Add photos" on an outing or a park. The browser sends a smaller copy without the location, and the API makes the sizes the site shows. To move or delete one, or make it a cover, open it and choose "Edit photo".

## Running it
```sh
npm run dev       # the site
npm run content   # check what's in content/
npm test
```

To see live conditions too, run `npm run api` in a second terminal. It needs `NPS_API_KEY`, `DOC_API_KEY` and `STORAGE_CONNECTION` in `api/src/Api/local.settings.json`. Run `npm run content` before building the API any other way, because it reads the list of places from there.

## Publishing changes to `content/`
Outings, excursions and tips written by hand reach the site through Azure Storage. The import is a dry run until you add `--apply`. These need `STORAGE_CONNECTION` in the same file.

```sh
npm run backup                      # copies what was edited on the site into content/
npm run storage:import
npm run storage:import -- --apply   # visible on the live site within a minute or so
npm run profile:snapshot            # updates content/profile.json from the live site
```

Then commit. Into empty storage, `storage:import` restores everything from `content/` and `photos-web/`, apart from who can sign in: run `npm run identity:link` for that.
