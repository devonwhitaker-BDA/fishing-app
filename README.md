# Fish helper

A web app that helps you pick the best lure and technique for the fish you're after. Pick your lake (or use your phone's GPS) and it combines:

- **Live weather** — air temperature history (to estimate water temperature), cloud cover, wind, rain and pressure trend
- **Time of year** — spring, summer, fall and ice-fishing patterns
- **Time of day** — sunrise and sunset, low light and darkness, and the moon's position
- **Your water** — clear, stained or muddy, plus anything you know better (like your boat's water temperature)

It recommends a lure, colour, depth, speed and how to fish it, with two backups and an 18-hour bite forecast.

A **Where to fish** map shows your lake on satellite imagery with:
- the depth contours where your fish should be right now (from Ontario's lake depth surveys, 10,000+ lakes)
- the shore the wind is blowing into, where baitfish get pushed
- up to three numbered starting spots, where that depth meets a steep drop-off or the windy shore
- fish sanctuaries (no fishing) nearby

For **Ontario** it also shows whether your species is **in season today**, the **catch limits** (sport and conservation licence), **size limits**, and any **lake-specific exceptions or fish sanctuaries** near you, for your Fisheries Management Zone (FMZ).

For **Quebec** it shows the same for your fishing zone (all 29, including the split zones 13, 19, 22 and 23): the fishing periods, daily catch limits, length limits and gear rules for 2026–27, and any water bodies with their own rules that match your lake by name. Quebec has no public zone-lookup service, so the app spots that you're in Quebec and asks you to pick your zone once per spot (with a link to the official zone map).

> Always check the official regulations before you keep a fish. This app is a guide, not legal advice.

## Species

Walleye, northern pike, largemouth bass, smallmouth bass, muskellunge, crappie, sunfish, yellow perch, channel catfish, lake trout, brook trout, and rainbow/brown trout.

## Running it

It's a static site with no build step and no API keys.

```sh
npm start          # serves on http://localhost:8000 (needs Python 3)
npm test           # unit tests (Node 18+)
```

Opening `index.html` directly from disk won't work, because browsers block loading the data files that way. Use the local server, or host it.

**On your phone at the lake:** GPS needs the page to be served over HTTPS. The easiest option is GitHub Pages (repo **Settings → Pages → Deploy from a branch → `main` / root**). Pages on a private repo needs a paid GitHub plan; otherwise any static host (Netlify, Cloudflare Pages, Vercel) works. Add it to your home screen for an app-like icon.

## Data sources

| What | Source | Notes |
|---|---|---|
| Weather | [Open-Meteo](https://open-meteo.com) | Free, no key |
| Lake search | [OpenStreetMap Nominatim](https://nominatim.org) | Free; please keep usage light (one search at a time) |
| Which zone you're in | Land Information Ontario, Fisheries Management Zone layer | Saved in `data/ontario/fmz-zones.json` |
| Lake depth charts, Ontario | Land Information Ontario, Bathymetry Index and Bathymetry Line layers (3,533 lakes) | Saved in `data/depth/`; approximate, never for navigation |
| Lake depth charts, Quebec | [Géobase des bathymétries de lac du Québec](https://www.donneesquebec.ca/recherche/dataset/bathymetries-lacs) (MELCCFP, CC-BY 4.0, 2,210 lakes) | Saved in `data/depth/`; approximate, never for navigation |
| Map tiles | Esri World Imagery, OpenStreetMap | Map drawn with [Leaflet](https://leafletjs.com) |
| Seasons and limits | [Ontario Fishing Regulations Summary](https://www.ontario.ca/document/ontario-fishing-regulations-summary), 2026 | Transcribed into `data/ontario/fmz-N.json` |
| Quebec periods and limits | [Sport fishing in Québec – periods, limits and exceptions](https://peche.faune.gouv.qc.ca/regpec/en/Info/Reglements), April 1 2026 – March 31 2027 | Transcribed into `data/quebec/zone-<slug>.json` |
| Which province you're in | OpenStreetMap Nominatim address | Used when the Ontario zone service finds nothing |

Contains information licensed under the [Open Government Licence – Ontario](https://www.ontario.ca/page/open-government-licence-ontario).

## How the regulations work

Each `data/ontario/fmz-N.json` keeps the official wording **verbatim**: season text like `"third Saturday in May to December 31"` and limits like `"S-4 and C-2; not more than 1 greater than 46 centimetres"`. The app (`js/regs.js`) works out from that text whether the season is open on today's date, and when it next opens or closes, including rules like "Friday before the fourth Saturday in April", Labour Day and leap years.

Waterbody exceptions, species exceptions and fish sanctuaries are matched to your lake by name, or by distance when the regulations give coordinates. Matching is a best effort: the box only says rules *may* apply, and links to the official zone page and the Fish ON-Line map for exact boundaries.

Quebec is simpler: every period on the official page has exact dates, so each rule in `data/quebec/zone-<slug>.json` stores the verbatim text plus ISO `from`/`to` dates (`js/quebec.js`). A species not named in a zone falls under that zone's "Other species" rows. Outfitters, ZECs, wildlife reserves and parks can set their own rules; the app says so.

### Depth charts

The depth charts are saved with the app, so it doesn't call the provincial map servers. The **Build lake depth charts** job (`.github/workflows/build-depth.yml`, run by hand from the repo's Actions tab) downloads them with `scripts/build_depth.py`, simplifies the lines to about 10 m, and commits:

- `data/depth/index.json` — one row per lake: id, name, province, bounding box, survey year
- `data/depth/lakes/<id>.json` — that lake's outline (Ontario) and depth lines
- `data/ontario/fmz-zones.json` — Ontario zone boundaries for the zone lookup

The app (`js/depth.js`) finds the lake you're on from the index, then loads only that lake's file. If the saved charts are missing it falls back to the live Ontario service. Re-run the job now and then to pick up newly surveyed lakes.

### Updating for a new year

Regulations change every year (the summary usually comes out in December). To update:

1. Re-transcribe each zone page into the same JSON shape (see any `fmz-N.json`).
2. Run `npm test`. One test checks that every season string still parses.
3. Quebec publishes new periods and limits each April 1. Re-transcribe each zone from the official page (the site's zone ids are listed in `js/quebec.js`) and run `npm test`.

## How the lure picks work

`js/lures.js` lists each species' lures with the water temperatures, light, wind, clarity and speed they suit. `js/engine.js` scores them against the current conditions:

- A **falling barometer** favours faster, reaction baits.
- **After a cold front**, under clear skies with rising pressure, it slows down.
- **Low light** favours topwater and baits that move a lot of water.
- **Clarity** drives colour: natural in clear water, bright or contrasting in stained, dark or loud in muddy.

Water temperature is estimated from a weighted average of the last 10 days' air temperatures. If you know the real number, type it in.

These are well-known rules of thumb, not guarantees. Tweak them in `js/lures.js` to match your own experience.

## Project layout

```
index.html          page
css/style.css       styles
js/app.js           UI and state
js/engine.js        lure scoring, water estimate, bite forecast (pure functions)
js/lures.js         species and lure knowledge base
js/regs.js          season parser, limits, exception matching (pure functions)
js/quebec.js        Quebec zones, periods and exception matching (pure functions)
js/services.js      weather, place search, GPS, zone lookup
js/draw.js          lure illustrations (SVG)
js/map.js           "Where to fish" map (Leaflet)
js/spots.js         wind-blown shore and suggested spots (pure functions)
js/depth.js         finds and loads the saved depth chart for a spot
scripts/            build_depth.py: downloads and saves the depth charts
data/ontario/       2026 Ontario regulations, one file per zone
data/quebec/        2026–27 Quebec periods and limits, one file per zone
data/depth/         saved lake depth charts, Ontario and Quebec
test/               node:test unit tests
```
