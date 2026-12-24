# National Park Planner

An adventure-first guide to national parks and beyond: hard hikes, long days, and first-hand notes from 38 parks.

**Status:** rebuilding from scratch. See [docs/PLAN.md](docs/PLAN.md).

## Content
- `content/places/`: one file per place (rank, visits, notes).
- `content/hikes/`: one file per hike (see `_TEMPLATE.md`).

## Adding a trip
In Claude Code, run `/log-trip` and say where you went, which hikes you did and where the photos are. It finds the AllTrails links and does the rest. By hand:

```sh
# Log a hike. Also marks the park visited. Add --partial if you didn't finish it.
npm run hike:new -- --place olympic --name "Hurricane Hill" --miles 3.2 --gain 650 --year 2027 --alltrails <url>

# Add photos (a folder or files; HEIC is fine). --hike also shows them on that hike's page.
npm run photos:add -- olympic ~/Downloads/olympic --hike olympic--hurricane-hill

npm run dev   # check it
```

Then commit. `photos-src/` holds the originals and is not in git, so back it up separately.
