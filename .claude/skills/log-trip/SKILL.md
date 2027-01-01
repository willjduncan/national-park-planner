---
name: log-trip
description: Log a park visit on this site - new hikes with AllTrails links and partially completed hikes. Use when the user says they visited a park, did a hike, or wants existing AllTrails links and stats rechecked.
---

# Log a trip

Start with `npm run backup`. It copies what the user changed on the site (outings, visits, excursions, links and tips) into `content/`, so you don't work from old versions. An outing with an `id` is on the site: change or delete it there, not in `content/owner.json`. The same goes for an excursion in `content/excursions.json`, unless it has `"unsent": true`. The user can also log outings and add excursions there themselves.

Work from what the user said. Ask only for what is missing and can't be looked up: which hikes, which year, and whether they finished each one.

## 1. Outings
1. Check `content/owner.json` for existing visits and outings, and `content/excursions.json` for excursions already listed (keys start with `<place>--`), so you don't duplicate one. A listed one only needs an outing. Each time they did it is its own outing.
2. Look each hike up with the AllTrails connector (`search_trails_by_name` with the park's coordinates, then `find_trails_near_location` if the match is poor). If the connector isn't available, say so and ask for links. Never guess a URL.
3. Check that the match is the route they did: right park, and length close to what they said. If several fit, ask.
4. Add a new hike to `content/excursions.json` with `"unsent": true`, under `<place>--<name>`. Outside the national parks, use the country's code in lower case as the place (`us--monument-valley`), and add `regions` (every state or region it's in, as spelled in `content/countries.json`), `area` if the place has a name, and `location` with the `lat` and `lng` of the start. Look those up; never guess them. The fields are in `ExcursionSchema` in `scripts/lib/schema.ts`. Drop anything after `?` in the AllTrails link.
5. Add the outing to `outings` in `content/owner.json` without an `id`: `excursion`, `year`, and `date`, `rating` and `notes` if they gave them. Its year must be in the `years` of the visit to that park. If there's no visit, add one. Outside the parks there are no visits.
6. Not a hike? Use a `type` from `content/excursion-types.json`, and put the tour company used in the outing's `company` (`name` and `url`). Shuttles, tickets, hut bookings and other pages to open are useful links (`"kind": "link"`, with a short note as `text`). Advice to read is a tip (`"kind": "tip"`, which can have a link too). Add either to `content/tips.json` without an `id`, and the import adds it to the site. If one applies to the whole park, add it under the park's slug: it also shows on the park's hikes. One with an `id` is already on the site and can only be changed there. Stops along a road are viewpoints or scenic drives, not hikes.
7. Several trails walked as one continuous hike are one excursion. Name the hikes folded into it in the outing's `notes`. If two outings share part of a route, give one of them `miles` with only the extra distance.

Rules for the numbers:
- An excursion's `miles` and `gainFt` are the listed AllTrails route, shared by everyone, always in miles and feet. The user's own go in the outing's `miles` and `gainFt`, only when they differ, and those are what the site shows. Tell them if the two differ a lot.
- With an outing's `miles` but no `gainFt`, the site shows the gain as unknown.
- `route` is `out-and-back`, `loop`, `lollipop` or `point-to-point`. Use the AllTrails route type, except that a loop reached by walking a stem out and back is a lollipop. For point-to-point, `miles` is one way.
- Never invent a gain. Leave it out if unknown. AllTrails gains in slot canyons (such as The Narrows) are GPS noise.
- Didn't finish: set `partial` on the outing. If they know roughly how far they got, add `miles`. Put what happened in `notes`, in their words.
- No AllTrails page: use `guide`, a link to a write-up.

## 2. The park
- Each country has its own ranking. New Zealand slugs start with `nz-`. The site converts distances to the units of the country.
- Rank a first visit last in its country, and leave every other `rank` alone. The ranking is edited on the site, so the import stops if those differ. Once it's published, the user can move the park with "Change the ranking" on the Parks page.
- Offer to add their take as `notes` on the visit, in their words. If a note was already edited on the site, change it there instead: the import won't write over it.

## 3. Check
Run `npm run content && npm test && npm --prefix web run lint && (cd web && npx tsc -b)`, then summarize what was added. The site shows the trip only after `npm run storage:import -- --apply` and `npm run profile:snapshot`. The first publishes to the live site right away, so do its dry run (no `--apply`), show the result, and ask first. If you replaced an outing with another, such as a longer route that includes it, ask the user to delete the old one on the site. Commit or push only when asked. Never put booking numbers, addresses or other people's names in the repo.

## Rechecking existing links
When asked, look existing hikes up again on AllTrails and report trails that moved, closed or changed length. Show the differences before editing, and don't overwrite numbers the user supplied.
