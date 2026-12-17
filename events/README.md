# Events

A personal list of events worth going to (Zouk, line dancing, other dance, concerts, trivia, festivals) within 100 miles of Grass Valley over the next 12 months.

## View it

The page loads JSON with `fetch`, which browsers block on `file://`. Serve the repo root over HTTP:

```sh
python -m http.server        # from the repo root
# open http://localhost:8000/events/
```

GitHub Pages serves it over HTTP already.

## How the data flows

```
data/sources.json ─┐                          ┌─> data/events.db  (SQLite: history, runs, caches)
data/manual.json ──┼─> python -m pipeline ────┤
scrapers (todo) ───┘   normalize · classify   └─> data/events.json ─> index.html
                       radius · upsert             (next 12 months, exported from the DB)
```

| File | What it is |
|---|---|
| `config.json` | Home location, radius, time horizon, and categories (label, color, icon, classifier keywords). The page and the pipeline both read it. |
| `data/manual.json` | Events you add by hand. The ones marked `"sample": true` are placeholders. Delete them once real data arrives. |
| `data/sources.json` | The sources to scrape. Each one names a scraper module and has an `enabled` flag. |
| `data/events.db` | **Generated.** The SQLite database the pipeline uses to remember things between runs. Committed to git, because the scheduled job needs that history. Delete it to start fresh. |
| `data/events.json` | **Generated.** Exported from the database. Don't edit it by hand. |
| `pipeline/model.py` | Event schema, normalization, keyword classifier, haversine distance. |
| `pipeline/store.py` | SQLite schema and queries: upserts, cancelled-event detection, page and geocode caches. |
| `pipeline/queries.sql` | Ready-made SQL queries to copy and run. |
| `pipeline/scrapers/` | One module per source. `base.Scraper` is the interface. `manual.py` is the reference implementation. |

## Commands

Run these from the `events/` folder:

```sh
python -m pipeline                 # scrape every enabled source into the DB, then export events.json
python -m pipeline export          # re-export events.json from the DB only (no scraping)
python -m pipeline stats           # row counts and each source's latest run
python -m pipeline sql "SELECT category, COUNT(*) FROM events GROUP BY category"
python -m pipeline sql             # interactive SQL prompt (.tables, .schema, .quit)
python -m pipeline discover URL... # find event feeds behind web pages, suggest sources.json entries
python -m pipeline prune           # drop cached pages and compact the DB (the scheduled job runs this before committing)
```

## Sources

The current sources and why each one is there are listed in `data/sources.json` (see each entry's `notes`):

| Source | Scraper | What it covers |
|---|---|---|
| GoNevadaCounty community calendar | `ical` (Trumba) | The county calendar. It's split into four Trumba "views" that each hold different events (trivia, contra and Gold Vibe events are only in some), so all four are listed. Identical events merge automatically. |
| Sierra Thread | `squarespace` | Regional listings. It listed the Gold Vibe line dancing through Jan 2026, and has nothing upcoming as of Dec 2026. |
| SYRCL | `ical` (Sugar Calendar) | River conservation events, filtered to the ones held at Gold Vibe. |
| CDSS | `ical` (The Events Calendar) | The 3rd Saturdays contra dance in Grass Valley. |
| Movita | `jsonld` | City pages for Grass Valley, Nevada City, Truckee, Lake Tahoe, Reno and Sacramento: concerts and nightlife the county calendar misses. Gives dates only, so these are all-day events, and each one merges into a timed county listing of the same show. |

**Duplicates:** listings of the same event are merged at export when they're at the same venue on the same day, with matching titles, and either start at the same time or one is all-day. This covers calendars that list one show twice, and two feeds titling the same dance differently. The page's event shows the first source's details. The other titles are kept in `alsoListedAs`.

## Finding new sources

`python -m pipeline discover <url>` fetches a venue's or organizer's page and looks for every common feed type: `.ics` and webcal links, Google Calendar embeds, Trumba, The Events Calendar and Sugar Calendar (WordPress), and Squarespace event pages. It checks that each candidate returns events, then prints a ready-to-paste `sources.json` entry. Some sites have no feed. Gold Vibe's own site and The Center for the Arts are examples. For those, check whether a community calendar already carries their events. Both of those are in the county calendar.

## Hunting for new sources automatically

`python -m pipeline hunt` runs on every scheduled refresh. It collects candidate sites from two places:
- **Links in events already collected** (venue and organizer websites). No setup needed.
- **Web search**, if a `BRAVE_SEARCH_API_KEY` is set. It searches for queries like "zouk Sacramento CA" and "line dancing Reno NV" from `config.json` → `discovery`, using a rotating batch of queries each run.

Each new domain goes through the feed finder. When a site has a feed, its events are scored: how many are upcoming, how many are local (within the radius, or in one of `discovery.localPlaces`), and how many of those are in your interest categories.
- **Auto-added:** a site with at least `autoAddMinInteresting` (3) interesting events, mostly local, is added to `sources.json` with an `autoAdded` date.
- **For review:** other sites with local events are listed in `data/candidates.json`.

```sh
python -m pipeline candidates            # what has been found
python -m pipeline accept minersfoundry.org
python -m pipeline reject some-site.com  # never suggest again
```

Social networks, ticketing platforms and big aggregators are on `discovery.skipDomains`, because one domain there hosts many unrelated organizers. Every fetch honors the site's `robots.txt`.

To turn on web search, create a Brave Search API key and add it in GitHub under **Settings → Secrets and variables → Actions** as `BRAVE_SEARCH_API_KEY`.

## Schedule

`.github/workflows/events.yml` runs every other Monday, at 14:00 UTC on even ISO weeks. It runs the tests, hunts for new sources, scrapes, exports, empties the page cache, and commits `events.json`, `events.db`, `sources.json` and `candidates.json` back to the repo. The hunt's findings appear on the run's summary page. To refresh now, use **Actions → Refresh events → Run workflow** on GitHub.

## The database

| Table | Holds |
|---|---|
| `events` | One row per unique event. The id is a hash of title, date and venue, so the same event listed by two sources is stored once. |
| `event_sources` | Which sources listed each event, and the run in which each last saw it. |
| `runs` | One row per source per run, with how many events it fetched and kept, and any error. |
| `raw_pages` | Cached HTTP responses (`Scraper.get(url)`). A re-run parses the cached copy without downloading the page again. |
| `geocode_cache` | Venue → coordinates lookups, so each venue is only looked up once. |

**Cancelled events:** when a source stops listing an event it used to list, the page tags the event "possibly cancelled". This only happens after a good run of that source, meaning one that returned at least one event, so a scraper that breaks and returns nothing doesn't flag everything. Sources marked `"authoritative": true` (just `manual`) are treated as complete lists, so anything removed from them is deleted outright.

**When two sources list the same event:** the first source to list it owns its details. Other sources only fill in fields that are blank. Put the most trustworthy sources first in `sources.json`.

You can open `data/events.db` in any SQLite tool, such as DB Browser for SQLite or the VS Code "SQLite Viewer" extension. Times are stored twice: `start_iso` keeps the original offset, and `start_utc` is converted to UTC so comparisons and sorting work.

## Adding an iCal feed

Many studios, venues and Google Calendars publish an `.ics` feed. In Google Calendar it's under Settings → *Public address in iCal format*. Add one entry to `data/sources.json` per feed:

```json
{ "id": "ical-my-studio", "scraper": "ical", "enabled": true,
  "url": "https://example.com/calendar.ics",
  "category": "zouk",
  "venue": { "name": "My Studio", "city": "Sacramento, CA", "lat": 38.58, "lng": -121.49 },
  "include": ["social", "zouk"], "exclude": ["private lesson"] }
```

Only `id`, `scraper`, `enabled` and `url` are required.
- **`category`** forces one category for the whole feed. Without it, each event is classified by its keywords.
- **`venue`** is the location used for events that don't give one. That's the usual case for a single-location studio.
- **`include` / `exclude`** filter a busy venue calendar down to the events you care about.

Feeds that repeat events are handled: weekly trivia, the 2nd Saturday social, skipped dates and moved dates. Cancelled and private events are dropped. Each feed gets its own entry, so if one feed fails to download, the others' events aren't flagged as possibly cancelled.

## Adding a scraper

1. Create `pipeline/scrapers/<name>.py` with a `Scraper` subclass whose `fetch()` returns raw dicts. Each dict needs at least `title` and `start`, where `start` is ISO 8601 with a UTC offset. Use `self.get(url)` to download pages, so responses go through the cache.
2. Register it in `pipeline/scrapers/__init__.py`.
3. Set `"enabled": true` on its entry in `data/sources.json`.
4. Run `python -m pipeline`.

Leaving out `category` is fine, because the keyword classifier assigns one. Leaving out `venue.lat`/`lng` is also fine. The pipeline checks `geocode_cache` for the venue first. If it isn't there, the event is still kept and the page shows "distance unknown".

## Tests

```sh
python -m unittest discover pipeline/tests -t .
```

Time zones: Windows Pythons often lack the IANA time zone database. `pipeline/tz.py` falls back to built-in US zone rules, which are exact for upcoming events. For zones outside the US, run `pip install tzdata`.

## Page features

- Category chips. Shift-click a chip to show only that category.
- Radius slider from 10 to 150 mi, with 100 mi as the default.
- Search.
- A 12-month strip showing how many events fall in each month.
- Interested / Going / Skip marks, saved in your browser's localStorage.
- **+ Calendar**, which downloads an `.ics` file for the event.

The pipeline keeps events out to `collectRadiusMiles` (150), so widening the slider past 100 shows more events.
