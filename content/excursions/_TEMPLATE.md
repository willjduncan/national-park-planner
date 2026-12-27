---
# An excursion: something anyone could do in a park, such as a hike, tour or rafting trip.
# What you did on it (years, partial, your own miles, notes, photos) is an outing in content/owner.json.
# Copy to content/excursions/<place-slug>--<name>.md, or run `npm run outing:new`. Files starting with _ are ignored.
name: Angels Landing            # example only
place: zion                     # slug of a file in content/places/
type: hike                      # an id from content/excursion-types.json
style: day-hike                 # hikes only: day-hike | overnight | multi-day | scramble | summit
miles: 4.8                      # required for hikes: round trip, as listed
gainFt: 1699                    # optional: total elevation gain, as listed
estHours: 4                     # optional
permit: Seasonal lottery        # optional: what it takes to get it
bestSeason: [spring, fall]      # optional
alltrails: https://www.alltrails.com/trail/us/utah/angels-landing-trail
# guide: https://example.com    # optional: a write-up, for routes AllTrails doesn't list
# booking: https://example.com  # optional: where to buy tickets
# logistics:                    # optional: shuttles, boats and other transport
#   - name: Park Shuttle
#     url: https://example.com
#     note: runs to the trailhead every 10 minutes
---
