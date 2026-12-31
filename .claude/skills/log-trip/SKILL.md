---
name: log-trip
description: Log a park visit on this site - new hikes with AllTrails links, partially completed hikes, and photos. Use when the user says they visited a park, did a hike, has trip photos to add, or wants existing AllTrails links and stats rechecked.
---

# Log a trip

Start with `npm run backup`. It copies what the user changed on the site (outings, visits, excursions, links and tips) into `content/`, so you don't work from old versions. An outing with an `id` is on the site: change or delete it there, not in `content/owner.json`. The same goes for an excursion in `content/excursions.json`, unless it has `"unsent": true`. The user can also log outings and add excursions there themselves.

Work from what the user said. Ask only for what is missing and can't be looked up: which hikes, which year, whether they finished each one, and where the photos are.

## 1. Outings
1. Check `content/owner.json` for existing visits and outings, and `content/excursions.json` for excursions already listed (keys start with `<place>--`), so you don't duplicate one. For a listed one, `outing:new --place ... --slug ... --year ...` is enough. Each time they did it is its own outing.
2. Look each hike up with the AllTrails connector (`search_trails_by_name` with the park's coordinates, then `find_trails_near_location` if the match is poor). If the connector isn't available, say so and ask for links. Never guess a URL.
3. Check that the match is the route they did: right park, and length close to what they said. If several fit, ask.
4. Run `npm run outing:new -- --place ... --name ... --miles ... --gain ... --route ... --year ... --alltrails ...`. Options are listed at the top of `scripts/outing-new.ts`.
5. Not a hike? Use `--type` with an id from `content/excursion-types.json`, `--booking <url>` for tickets, and `--company` and `--company-url` for the tour company used. Shuttles, hut bookings and other pages to open are useful links (`"kind": "link"`, with a short note as `text`). Advice to read is a tip (`"kind": "tip"`, which can have a link too). Add either to `content/tips.json` without an `id`, and the import adds it to the site. If one applies to the whole park, add it under the park's slug: it also shows on the park's hikes. One with an `id` is already on the site and can only be changed there. Stops along a road are viewpoints or scenic drives, not hikes.
6. Several trails walked as one continuous hike are one excursion. Name the hikes folded into it in the outing's `--note`. If two outings share part of a route, give one of them `--my-miles` with only the extra distance.

Rules for the numbers:
- `--miles` and `--gain` are the listed AllTrails route, shared by everyone. The user's own numbers go in `--my-miles` and `--my-gain`, only when they differ, and those are what the site shows. Tell them if the two differ a lot.
- With `--my-miles` but no `--my-gain`, the site shows the gain as unknown.
- `--route` is `out-and-back`, `loop`, `lollipop` or `point-to-point`. Use the AllTrails route type, except that a loop reached by walking a stem out and back is a lollipop. For point-to-point, `--miles` is one way.
- Never invent a gain. Leave it out if unknown. AllTrails gains in slot canyons (such as The Narrows) are GPS noise.
- Didn't finish: add `--partial`. If they know roughly how far they got, add `--my-miles`. Put what happened in `--note`, in their words.
- No AllTrails page: use `--guide <url>`.

## 2. Photos
- `npm run photos:add -- <place> <folder or files> [--outing <excursion-slug>] [--year <year>]`. It copies, so originals stay put. It strips all metadata, including GPS.
- Look at the photos before importing. Leave out near-duplicates and anything private (documents, tickets, screens), and tell the user what you skipped. Aim for about 10 per park.
- The first id in the visit's `photos` list in `content/owner.json` is the hero image.

## 3. The park
- Each country has its own ranking. New Zealand slugs start with `nz-`. `--miles` and `--gain` are always miles and feet, and the site converts them.
- A first visit is ranked last in its country. Ask where it belongs, then renumber the `rank` values in `content/owner.json`.
- Offer to add their take as `notes` on the visit, in their words. If a note was already edited on the site, change it there instead: the import won't write over it.

## 4. Check
Run `npm run content && npm test && npm --prefix web run lint && (cd web && npx tsc -b)`, then summarize what was added. The site shows the trip only after `npm run storage:import -- --apply` and `npm run profile:snapshot`. The first publishes to the live site right away, so do its dry run (no `--apply`), show the result, and ask first. If you replaced an outing with another, such as a longer route that includes it, ask the user to delete the old one on the site. Commit or push only when asked. Never put booking numbers, addresses or other people's names in the repo.

## Rechecking existing links
When asked, look existing hikes up again on AllTrails and report trails that moved, closed or changed length. Show the differences before editing, and don't overwrite numbers the user supplied.
