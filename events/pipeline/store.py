"""SQLite store for the events pipeline.

The database (data/events.db) is the pipeline's memory between runs. It holds:

  events         one row per unique event (id = hash of title + date + venue)
  event_sources  which sources listed each event, and in which run they last saw it
  runs           one row per source per pipeline run, with counts and any error
  raw_pages      cached HTTP responses, so a scraper can be re-parsed without re-fetching
  geocode_cache  venue -> coordinates lookups, so each venue is geocoded once

"Missing" events: if a source's latest good run no longer lists an event it used
to list, the event is probably cancelled. The export flags it instead of
dropping it. A run counts as good when it succeeded and fetched more than 0
events, so a broken scraper that returns nothing doesn't flag everything.
Sources marked "authoritative" in sources.json (like manual.json) are treated
as complete: anything they drop is deleted outright.
"""
from __future__ import annotations

import hashlib
import json
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path

SCHEMA_VERSION = 4

SCHEMA = """
CREATE TABLE IF NOT EXISTS events (
  id             TEXT PRIMARY KEY,
  source_id      TEXT NOT NULL,            -- source that owns the fields (first to list it)
  title          TEXT NOT NULL,
  category       TEXT NOT NULL,
  start_iso      TEXT NOT NULL,            -- as given, with its UTC offset
  end_iso        TEXT,
  start_utc      TEXT NOT NULL,            -- normalized to UTC so text sorting is time order
  end_utc        TEXT,
  all_day        INTEGER NOT NULL DEFAULT 0,
  venue_name     TEXT NOT NULL DEFAULT '',
  venue_address  TEXT NOT NULL DEFAULT '',  -- full address as the source gave it
  venue_city     TEXT NOT NULL DEFAULT '',
  lat            REAL,
  lng            REAL,
  distance_miles REAL,
  price          TEXT NOT NULL DEFAULT '',
  url            TEXT NOT NULL DEFAULT '',
  description    TEXT NOT NULL DEFAULT '',
  sample         INTEGER NOT NULL DEFAULT 0,
  source_created  TEXT,                    -- when the organizer created it (if the source says)
  source_modified TEXT,                    -- when the organizer last edited it (if the source says)
  first_seen     TEXT NOT NULL,            -- when this pipeline first found it ("created")
  last_seen      TEXT NOT NULL,            -- last run that listed it
  modified_at    TEXT NOT NULL,            -- last time its details actually changed ("modified")
  content_hash   TEXT                      -- hash of the detail fields, to detect changes
);
CREATE INDEX IF NOT EXISTS events_start ON events(start_utc);

CREATE TABLE IF NOT EXISTS event_sources (
  event_id     TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  source_id    TEXT NOT NULL,
  first_seen   TEXT NOT NULL,
  last_seen    TEXT NOT NULL,
  last_run_id  INTEGER NOT NULL,
  PRIMARY KEY (event_id, source_id)
);
CREATE INDEX IF NOT EXISTS event_sources_source ON event_sources(source_id, last_run_id);

CREATE TABLE IF NOT EXISTS runs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id    TEXT NOT NULL,
  started_at   TEXT NOT NULL,
  finished_at  TEXT,
  ok           INTEGER NOT NULL DEFAULT 0,
  fetched      INTEGER NOT NULL DEFAULT 0,
  kept         INTEGER NOT NULL DEFAULT 0,
  error        TEXT
);
CREATE INDEX IF NOT EXISTS runs_source ON runs(source_id, ok, id);

CREATE TABLE IF NOT EXISTS raw_pages (
  url         TEXT PRIMARY KEY,
  source_id   TEXT NOT NULL,
  fetched_at  TEXT NOT NULL,
  status      INTEGER,
  body        TEXT
);

CREATE TABLE IF NOT EXISTS candidates (       -- sites found by `pipeline hunt`
  domain       TEXT PRIMARY KEY,
  status       TEXT NOT NULL,              -- candidate, added, rejected, irrelevant, no-feed
  found_via    TEXT,
  found_url    TEXT,
  feed_url     TEXT,
  scraper      TEXT,
  kind         TEXT,
  upcoming     INTEGER NOT NULL DEFAULT 0,
  local        INTEGER NOT NULL DEFAULT 0,
  interesting  INTEGER NOT NULL DEFAULT 0,
  sample       TEXT,
  note         TEXT,
  first_seen   TEXT NOT NULL,
  checked_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS geocode_cache (
  query         TEXT PRIMARY KEY,          -- lowercased "venue name, city"
  lat           REAL,                      -- NULL = looked up, not found
  lng           REAL,
  display_name  TEXT,
  looked_up_at  TEXT NOT NULL
);
"""


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def to_utc(iso: str | None) -> str | None:
    if not iso:
        return None
    return datetime.fromisoformat(iso).astimezone(timezone.utc).isoformat(timespec="seconds")


class Store:
    def __init__(self, path: Path):
        self.path = path
        self.db = sqlite3.connect(path)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA foreign_keys = ON")
        self._migrate()

    def close(self) -> None:
        self.db.close()

    def __enter__(self) -> "Store":
        return self

    def __exit__(self, *exc) -> None:
        self.close()

    def _migrate(self) -> None:
        version = self.db.execute("PRAGMA user_version").fetchone()[0]
        if version > SCHEMA_VERSION:
            raise RuntimeError(f"{self.path} is schema v{version}; this code knows v{SCHEMA_VERSION}")
        with self.db:
            self.db.executescript(SCHEMA)
            if 1 <= version < 2:  # v2 added all-day events
                self.db.execute("ALTER TABLE events ADD COLUMN all_day INTEGER NOT NULL DEFAULT 0")
            if 1 <= version < 3:  # v3: address, real modified date, organizer dates
                self.db.execute("ALTER TABLE events RENAME COLUMN updated_at TO modified_at")
                for col in ("venue_address TEXT NOT NULL DEFAULT ''", "source_created TEXT",
                            "source_modified TEXT", "content_hash TEXT"):
                    self.db.execute(f"ALTER TABLE events ADD COLUMN {col}")
            # v4 only added the candidates table, which CREATE TABLE IF NOT EXISTS covers.
            # Next migration: `if 1 <= version < 5: ...`
            self.db.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")

    # ---------- Runs ----------
    def start_run(self, source_id: str) -> int:
        with self.db:
            cur = self.db.execute(
                "INSERT INTO runs (source_id, started_at) VALUES (?, ?)", (source_id, utc_now())
            )
        return cur.lastrowid

    def finish_run(self, run_id: int, *, ok: bool, fetched: int = 0, kept: int = 0,
                   error: str | None = None) -> None:
        with self.db:
            self.db.execute(
                "UPDATE runs SET finished_at = ?, ok = ?, fetched = ?, kept = ?, error = ? WHERE id = ?",
                (utc_now(), int(ok), fetched, kept, error, run_id),
            )

    # ---------- Events ----------
    def upsert_event(self, ev: dict, run_id: int) -> None:
        """Insert or refresh one normalized event and record that this source saw it.

        Fields are only overwritten by the source that owns the row (the first
        source to list it), so a lower-priority duplicate can't clobber better data.
        """
        now = utc_now()
        v = ev["venue"]
        self.db.execute(
            """
            INSERT INTO events (id, source_id, title, category, start_iso, end_iso, start_utc, end_utc, all_day,
                                venue_name, venue_address, venue_city, lat, lng, distance_miles, price, url,
                                description, sample, source_created, source_modified,
                                first_seen, last_seen, modified_at)
            VALUES (:id, :source, :title, :category, :start, :end, :start_utc, :end_utc, :all_day,
                    :venue_name, :venue_address, :venue_city, :lat, :lng, :distance, :price, :url,
                    :description, :sample, :source_created, :source_modified,
                    :now, :now, :now)
            ON CONFLICT(id) DO UPDATE SET
              last_seen = excluded.last_seen,
              title = CASE WHEN events.source_id = excluded.source_id THEN excluded.title ELSE events.title END,
              category = CASE WHEN events.source_id = excluded.source_id THEN excluded.category ELSE events.category END,
              start_iso = CASE WHEN events.source_id = excluded.source_id THEN excluded.start_iso ELSE events.start_iso END,
              end_iso = CASE WHEN events.source_id = excluded.source_id THEN excluded.end_iso ELSE events.end_iso END,
              start_utc = CASE WHEN events.source_id = excluded.source_id THEN excluded.start_utc ELSE events.start_utc END,
              end_utc = CASE WHEN events.source_id = excluded.source_id THEN excluded.end_utc ELSE events.end_utc END,
              all_day = CASE WHEN events.source_id = excluded.source_id THEN excluded.all_day ELSE events.all_day END,
              venue_name = CASE WHEN events.source_id = excluded.source_id THEN excluded.venue_name ELSE events.venue_name END,
              venue_city = CASE WHEN events.source_id = excluded.source_id THEN excluded.venue_city ELSE events.venue_city END,
              venue_address = CASE WHEN events.source_id = excluded.source_id OR events.venue_address = ''
                                   THEN excluded.venue_address ELSE events.venue_address END,
              source_created = CASE WHEN events.source_id = excluded.source_id THEN excluded.source_created ELSE events.source_created END,
              source_modified = CASE WHEN events.source_id = excluded.source_id THEN excluded.source_modified ELSE events.source_modified END,
              lat = COALESCE(CASE WHEN events.source_id = excluded.source_id THEN excluded.lat END, events.lat, excluded.lat),
              lng = COALESCE(CASE WHEN events.source_id = excluded.source_id THEN excluded.lng END, events.lng, excluded.lng),
              distance_miles = COALESCE(CASE WHEN events.source_id = excluded.source_id THEN excluded.distance_miles END,
                                        events.distance_miles, excluded.distance_miles),
              price = CASE WHEN events.source_id = excluded.source_id OR events.price = '' THEN excluded.price ELSE events.price END,
              url = CASE WHEN events.source_id = excluded.source_id OR events.url = '' THEN excluded.url ELSE events.url END,
              description = CASE WHEN events.source_id = excluded.source_id OR events.description = ''
                                 THEN excluded.description ELSE events.description END,
              sample = CASE WHEN events.source_id = excluded.source_id THEN excluded.sample ELSE events.sample END
            """,
            {
                "id": ev["id"], "source": ev["source"], "title": ev["title"], "category": ev["category"],
                "start": ev["start"], "end": ev["end"],
                "start_utc": to_utc(ev["start"]), "end_utc": to_utc(ev["end"]), "all_day": int(ev["allDay"]),
                "venue_name": v["name"], "venue_address": v.get("address", ""), "venue_city": v["city"], "lat": v["lat"], "lng": v["lng"],
                "distance": ev["distanceMiles"], "price": ev["price"], "url": ev["url"],
                "description": ev["description"], "sample": int(ev["sample"]), "now": now,
                "source_created": ev.get("sourceCreated"), "source_modified": ev.get("sourceModified"),
            },
        )
        self._refresh_modified(ev["id"], now)
        self.db.execute(
            """
            INSERT INTO event_sources (event_id, source_id, first_seen, last_seen, last_run_id)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(event_id, source_id) DO UPDATE SET
              last_seen = excluded.last_seen, last_run_id = excluded.last_run_id
            """,
            (ev["id"], ev["source"], now, now, run_id),
        )

    CONTENT_FIELDS = ("title", "category", "start_iso", "end_iso", "all_day", "venue_name", "venue_address",
                      "venue_city", "lat", "lng", "price", "url", "description")

    def _refresh_modified(self, event_id: str, now: str) -> None:
        """Bump modified_at only when the stored details actually changed."""
        row = self.db.execute(
            f"SELECT {', '.join(self.CONTENT_FIELDS)}, content_hash FROM events WHERE id = ?", (event_id,)
        ).fetchone()
        digest = hashlib.sha1(json.dumps([row[f] for f in self.CONTENT_FIELDS]).encode()).hexdigest()
        if row["content_hash"] is None:      # new row (modified_at = now already) or just migrated: keep date
            self.db.execute("UPDATE events SET content_hash = ? WHERE id = ?", (digest, event_id))
        elif row["content_hash"] != digest:
            self.db.execute("UPDATE events SET content_hash = ?, modified_at = ? WHERE id = ?",
                            (digest, now, event_id))

    def prune_authoritative(self, source_id: str, run_id: int) -> int:
        """For a complete source, forget links it no longer lists. Then delete orphaned events."""
        self.db.execute(
            "DELETE FROM event_sources WHERE source_id = ? AND last_run_id < ?", (source_id, run_id)
        )
        cur = self.db.execute(
            "DELETE FROM events WHERE id NOT IN (SELECT event_id FROM event_sources)"
        )
        return cur.rowcount

    def export_rows(self, now_utc: str, horizon_utc: str) -> list[sqlite3.Row]:
        """Events in the time window, with a `missing` flag. Missing means every
        source that listed the event has had a good run since it last saw it."""
        return self.db.execute(
            """
            SELECT e.*,
              NOT EXISTS (
                SELECT 1 FROM event_sources es
                WHERE es.event_id = e.id
                  AND es.last_run_id >= COALESCE(
                        (SELECT MAX(r.id) FROM runs r
                         WHERE r.source_id = es.source_id AND r.ok = 1 AND r.fetched > 0), 0)
              ) AS missing,
              (SELECT group_concat(source_id, ',') FROM event_sources WHERE event_id = e.id) AS sources
            FROM events e
            WHERE COALESCE(e.end_utc, e.start_utc) >= ? AND e.start_utc <= ?
            ORDER BY e.start_utc
            """,
            (now_utc, horizon_utc),
        ).fetchall()

    # ---------- Raw page cache ----------
    def get_page(self, url: str, max_age_hours: float) -> str | None:
        row = self.db.execute("SELECT fetched_at, body FROM raw_pages WHERE url = ?", (url,)).fetchone()
        if not row:
            return None
        age = datetime.now(timezone.utc) - datetime.fromisoformat(row["fetched_at"])
        return row["body"] if age.total_seconds() <= max_age_hours * 3600 else None

    def put_page(self, url: str, source_id: str, status: int, body: str) -> None:
        with self.db:
            self.db.execute(
                """INSERT INTO raw_pages (url, source_id, fetched_at, status, body) VALUES (?, ?, ?, ?, ?)
                   ON CONFLICT(url) DO UPDATE SET fetched_at = excluded.fetched_at,
                     status = excluded.status, body = excluded.body, source_id = excluded.source_id""",
                (url, source_id, utc_now(), status, body),
            )

    # ---------- Geocode cache ----------
    @staticmethod
    def geocode_key(name: str, city: str) -> str:
        return ", ".join(p.strip() for p in (name, city) if p and p.strip()).lower()

    def get_geocode(self, name: str, city: str) -> tuple[float, float] | None:
        row = self.db.execute(
            "SELECT lat, lng FROM geocode_cache WHERE query = ?", (self.geocode_key(name, city),)
        ).fetchone()
        if row and row["lat"] is not None:
            return row["lat"], row["lng"]
        return None

    def put_geocode(self, name: str, city: str, lat: float | None, lng: float | None,
                    display_name: str = "") -> None:
        with self.db:
            self.db.execute(
                """INSERT INTO geocode_cache (query, lat, lng, display_name, looked_up_at)
                   VALUES (?, ?, ?, ?, ?)
                   ON CONFLICT(query) DO UPDATE SET lat = excluded.lat, lng = excluded.lng,
                     display_name = excluded.display_name, looked_up_at = excluded.looked_up_at""",
                (self.geocode_key(name, city), lat, lng, display_name, utc_now()),
            )

    def prune_cache(self, older_than_days: float = 0) -> int:
        """Drop cached HTTP responses (older than N days; 0 = all) and compact the file.
        Run before committing the database so the repo doesn't fill with page copies."""
        cutoff = (datetime.now(timezone.utc) - timedelta(days=older_than_days)).isoformat(timespec="seconds")
        with self.db:
            n = self.db.execute("DELETE FROM raw_pages WHERE fetched_at <= ?", (cutoff,)).rowcount
        self.db.execute("VACUUM")
        return n

    # ---------- Hunt candidates ----------
    CANDIDATE_FIELDS = ("status", "found_via", "found_url", "feed_url", "scraper", "kind",
                        "upcoming", "local", "interesting", "sample", "note")

    def record_candidate(self, c: dict) -> None:
        now = utc_now()
        vals = {f: c.get(f) for f in self.CANDIDATE_FIELDS}
        for f in ("upcoming", "local", "interesting"):
            vals[f] = vals[f] or 0
        with self.db:
            self.db.execute(
                f"""INSERT INTO candidates (domain, {", ".join(self.CANDIDATE_FIELDS)}, first_seen, checked_at)
                    VALUES (:domain, {", ".join(":" + f for f in self.CANDIDATE_FIELDS)}, :now, :now)
                    ON CONFLICT(domain) DO UPDATE SET checked_at = excluded.checked_at,
                    {", ".join(f"{f} = COALESCE(excluded.{f}, candidates.{f})" for f in self.CANDIDATE_FIELDS)}""",
                {"domain": c["domain"], "now": now, **vals},
            )

    def set_candidate_status(self, domain: str, status: str) -> None:
        with self.db:
            self.db.execute("UPDATE candidates SET status = ? WHERE domain = ?", (status, domain))

    # ---------- Reporting ----------
    def summary(self) -> dict:
        q = lambda sql: self.db.execute(sql).fetchone()[0]
        return {
            "events": q("SELECT COUNT(*) FROM events"),
            "runs": q("SELECT COUNT(*) FROM runs"),
            "cachedPages": q("SELECT COUNT(*) FROM raw_pages"),
            "geocoded": q("SELECT COUNT(*) FROM geocode_cache"),
        }


def row_to_event(row: sqlite3.Row) -> dict:
    """Shape a DB row into the JSON the page reads."""
    return {
        "id": row["id"],
        "title": row["title"],
        "category": row["category"],
        "start": row["start_iso"],
        "end": row["end_iso"],
        "allDay": bool(row["all_day"]),
        "venue": {"name": row["venue_name"], "address": row["venue_address"], "city": row["venue_city"],
                  "lat": row["lat"], "lng": row["lng"]},
        "distanceMiles": row["distance_miles"],
        "price": row["price"],
        "url": row["url"],
        "description": row["description"],
        "source": row["source_id"],
        "sources": (row["sources"] or "").split(","),
        "sample": bool(row["sample"]),
        "firstSeen": row["first_seen"],
        "modifiedAt": row["modified_at"],
        "sourceCreated": row["source_created"],
        "sourceModified": row["source_modified"],
        "status": "missing" if row["missing"] else "active",
    }


def dumps(obj) -> str:
    return json.dumps(obj, indent=2, ensure_ascii=False) + "\n"
