---
name: log-trip
description: Log a park visit on this site - new hikes with AllTrails links, partially completed hikes, and photos. Use when the user says they visited a park, did a hike, has trip photos to add, or wants existing AllTrails links and stats rechecked.
---

# Log a trip

Work from what the user said. Ask only for what is missing and can't be looked up: which hikes, which year, whether they finished each one, and where the photos are.

## 1. Hikes
1. Read `content/places/<slug>.md` and list `content/hikes/<slug>--*.md` so you don't duplicate a hike. For a repeat, `hike:new` with the same name (or `--slug`) and a new `--year` just adds the year.
2. Look each hike up with the AllTrails connector (`search_trails_by_name` with the park's coordinates, then `find_trails_near_location` if the match is poor). If the connector isn't available, say so and ask for links. Never guess a URL.
3. Check that the match is the route they did: right park, and length close to what they said. If several fit, ask.
4. Run `npm run hike:new -- --place ... --name ... --miles ... --gain ... --year ... --alltrails ...`. Options are listed at the top of `scripts/hike-new.ts`.

Rules for the numbers:
- The user's own distance and gain win over AllTrails. Tell them if the two differ a lot.
- Never invent a gain. Leave it out if unknown. AllTrails gains in slot canyons (such as The Narrows) are GPS noise.
- Didn't finish: add `--partial`. Miles and gain then describe the route, not how far they got. If there was no set route, use their rough distance and leave the gain out. Put what happened in `--note`, in their words.
- No AllTrails page: use `--guide <url>`.

## 2. Photos
- `npm run photos:add -- <place> <folder or files> [--hike <hike-slug>]`. It copies, so originals stay put. It strips all metadata, including GPS.
- Look at the photos before importing. Leave out near-duplicates and anything private (documents, tickets, screens), and tell the user what you skipped. Aim for about 10 per park.
- The first id in the place's `photos:` list is the hero image.

## 3. The park
- A first visit is ranked last. Ask where it belongs, then renumber the `rank:` lines in `content/places/`.
- Offer to add their take as notes, in their words.

## 4. Check
Run `npm run content && npm test && npm --prefix web run lint && (cd web && npx tsc -b)`, then summarize what was added. Commit or push only when asked. Never put booking numbers, addresses or other people's names in the repo.

## Rechecking existing links
When asked, look existing hikes up again on AllTrails and report trails that moved, closed or changed length. Show the differences before editing, and don't overwrite numbers the user supplied.
