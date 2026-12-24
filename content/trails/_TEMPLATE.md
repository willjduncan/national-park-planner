---
# Shared facts about a trail: the listed route, the same for everyone.
# What you did on it (years, partial, your own miles, notes, photos) goes in content/owner.json.
# Copy to content/trails/<place-slug>--<trail-slug>.md, or run `npm run hike:new`. Files starting with _ are ignored.
name: Angels Landing            # example only
place: zion                     # slug of a file in content/places/
type: day-hike                  # day-hike | overnight | multi-day | scramble | summit
miles: 4.8                      # round trip, as listed
gainFt: 1699                    # optional: total elevation gain, as listed
estHours: 4                     # optional
permit: Seasonal lottery        # optional: what it takes to get it
bestSeason: [spring, fall]      # optional
alltrails: https://www.alltrails.com/trail/us/utah/angels-landing-trail
# guide: https://example.com    # optional: a write-up, for routes AllTrails doesn't list
---
