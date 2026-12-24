# National Park Planner

An adventure-first guide to national parks and beyond: hard hikes, long days, and first-hand notes from 38 parks.

**Status:** rebuilding from scratch. See [docs/PLAN.md](docs/PLAN.md).

## Content
Shared facts, the same for everyone:
- `content/places/`: one file per place.
- `content/trails/`: one file per trail, with the listed distance and gain (see `_TEMPLATE.md`).

My own history:
- `content/owner.json`: my visits, ranks, hikes, notes and photo lists. It will move to a database when the app gets sign-in (see the plan).

## Adding a trip
In Claude Code, run `/log-trip` and say where you went, which hikes you did and where the photos are. It finds the AllTrails links and does the rest. By hand:

```sh
# Log a hike. Also marks the park visited. --miles and --gain are the listed route.
# Add --partial if you didn't finish it, or --my-miles and --my-gain if you did something different.
npm run hike:new -- --place olympic --name "Hurricane Hill" --miles 3.2 --gain 650 --year 2027 --alltrails <url>

# Add photos (a folder or files; HEIC is fine). --hike also shows them on that hike's page.
npm run photos:add -- olympic ~/Downloads/olympic --hike olympic--hurricane-hill

npm run dev   # check it
```

Then commit. `photos-src/` holds the originals and is not in git, so back it up separately.
