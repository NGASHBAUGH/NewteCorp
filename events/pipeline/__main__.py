"""Events pipeline CLI. Run from the events/ folder.

    python -m pipeline               scrape every enabled source into data/events.db, then export
    python -m pipeline export        re-export data/events.json from the database only
    python -m pipeline sql "SELECT ..."   run SQL against data/events.db and print the results
    python -m pipeline sql           open an interactive SQL prompt
    python -m pipeline stats         show row counts and the latest run per source
    python -m pipeline discover URL...   find event feeds behind web pages and suggest sources.json entries
    python -m pipeline prune [--cache-days N]   drop cached pages (default: all) and compact the database
    python -m pipeline hunt          look for new local sites with event feeds (see pipeline/hunt.py)
    python -m pipeline candidates    list sites the hunt found
    python -m pipeline accept DOMAIN / reject DOMAIN   add a found site to sources.json / hide it

Run steps: fetch each enabled source, normalize, keep events within
collectRadiusMiles (or with an unknown distance), upsert into SQLite, then export
the next `horizonMonths` to data/events.json for the page.
"""
from __future__ import annotations

import argparse
import json
import os
import sqlite3
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from .model import merge_same_slot, normalize
from .scrapers import SCRAPERS
from .store import Store, dumps, row_to_event

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
DB_PATH = DATA / "events.db"


def load_json(path: Path) -> dict:
    with path.open(encoding="utf-8") as f:
        return json.load(f)


# ---------- run ----------
def fill_coords_from_cache(raw: dict, store: Store) -> None:
    venue = raw.get("venue") or {}
    if venue.get("lat") is None and (venue.get("address") or venue.get("name") or venue.get("city")):
        hit = (store.get_geocode(venue["address"], "") if venue.get("address") else None) \
            or store.get_geocode(venue.get("name", ""), venue.get("city", ""))
        if hit:
            raw["venue"] = {**venue, "lat": hit[0], "lng": hit[1]}


def scrape(store: Store, config: dict) -> None:
    sources = load_json(DATA / "sources.json")["sources"]
    max_miles = config.get("collectRadiusMiles", config["radiusMiles"])

    for source in sources:
        if not source.get("enabled"):
            continue
        cls = SCRAPERS.get(source["scraper"])
        if cls is None:
            print(f"[skip]  {source['id']}: no scraper named {source['scraper']!r}", file=sys.stderr)
            continue

        run_id = store.start_run(source["id"])
        try:
            raw_events = cls(source, DATA, store, config).fetch()
        except Exception as exc:  # one broken source shouldn't stop the run
            store.finish_run(run_id, ok=False, error=f"{type(exc).__name__}: {exc}")
            print(f"[error] {source['id']}: {exc}", file=sys.stderr)
            continue

        kept = 0
        with store.db:  # one transaction per source
            for raw in raw_events:
                fill_coords_from_cache(raw, store)
                try:
                    ev = normalize(raw, source["id"], config)
                except ValueError as exc:
                    print(f"[bad]   {source['id']}: {exc}", file=sys.stderr)
                    continue
                if ev["distanceMiles"] is not None and ev["distanceMiles"] > max_miles:
                    continue
                store.upsert_event(ev, run_id)
                kept += 1
            pruned = store.prune_authoritative(source["id"], run_id) if source.get("authoritative") else 0
        store.finish_run(run_id, ok=True, fetched=len(raw_events), kept=kept)
        extra = f", {pruned} removed" if pruned else ""
        print(f"[ok]    {source['id']}: {kept}/{len(raw_events)} events stored{extra}")


# ---------- export ----------
def export(store: Store, config: dict) -> None:
    now = datetime.now(timezone.utc)
    horizon = now + timedelta(days=round(30.44 * config["horizonMonths"]))
    rows = store.export_rows(now.isoformat(timespec="seconds"), horizon.isoformat(timespec="seconds"))
    events = [row_to_event(r) for r in rows]
    merged = len(events)
    events = merge_same_slot(events)
    merged -= len(events)
    out = {"generatedAt": now.isoformat(timespec="seconds"), "count": len(events), "events": events}
    (DATA / "events.json").write_text(dumps(out), encoding="utf-8", newline="\n")
    missing = sum(e["status"] == "missing" for e in events)
    notes = [f"{merged} duplicate listings merged"] if merged else []
    notes += [f"{missing} possibly cancelled"] if missing else []
    print(f"Exported {len(events)} events to data/events.json" + (f" ({', '.join(notes)})" if notes else ""))


# ---------- sql / stats ----------
def print_rows(cur: sqlite3.Cursor) -> None:
    if cur.description is None:
        print(f"OK ({cur.rowcount} rows changed)")
        return
    cols = [d[0] for d in cur.description]
    rows = [["" if v is None else str(v) for v in r] for r in cur.fetchall()]
    widths = [min(40, max([len(c)] + [len(r[i]) for r in rows])) for i, c in enumerate(cols)]
    line = lambda vals: "  ".join(v[:w].ljust(w) for v, w in zip(vals, widths))
    print(line(cols))
    print("  ".join("-" * w for w in widths))
    for r in rows:
        print(line(r))
    print(f"({len(rows)} rows)")


def run_sql(store: Store, sql: str | None) -> int:
    if sql:
        try:
            with store.db:
                print_rows(store.db.execute(sql))
        except sqlite3.Error as exc:
            print(f"SQL error: {exc}", file=sys.stderr)
            return 1
        return 0

    print("SQLite prompt on data/events.db. End statements with ';'. Type .tables, .schema, or .quit")
    buf = ""
    while True:
        try:
            line = input("sql> " if not buf else "...> ")
        except (EOFError, KeyboardInterrupt):
            print()
            return 0
        cmd = line.strip()
        if not buf and cmd in (".quit", ".exit"):
            return 0
        if not buf and cmd == ".tables":
            for (name,) in store.db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"):
                print(name)
            continue
        if not buf and cmd == ".schema":
            for (s,) in store.db.execute("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL"):
                print(s + ";\n")
            continue
        buf += line + "\n"
        if sqlite3.complete_statement(buf):
            try:
                with store.db:
                    print_rows(store.db.execute(buf))
            except sqlite3.Error as exc:
                print(f"SQL error: {exc}")
            buf = ""


def stats(store: Store) -> None:
    for k, v in store.summary().items():
        print(f"{k:>12}: {v}")
    print()
    print_rows(store.db.execute(
        """SELECT source_id, MAX(id) AS last_run, started_at, ok, fetched, kept, error
           FROM runs GROUP BY source_id ORDER BY source_id"""))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m pipeline", description="Events data pipeline")
    parser.add_argument("--db", type=Path, default=DB_PATH, help="SQLite file (default: data/events.db)")
    sub = parser.add_subparsers(dest="cmd")
    sub.add_parser("run", help="scrape + export (default)")
    sub.add_parser("export", help="export events.json from the database only")
    p_sql = sub.add_parser("sql", help="run SQL, or open a prompt if no query is given")
    p_sql.add_argument("query", nargs="?")
    sub.add_parser("stats", help="row counts and latest run per source")
    p_prune = sub.add_parser("prune", help="drop cached pages and compact the database")
    p_prune.add_argument("--cache-days", type=float, default=0, help="keep pages newer than this (default 0 = drop all)")
    sub.add_parser("hunt", help="look for new local sites with event feeds")
    sub.add_parser("candidates", help="list sites the hunt found")
    p_acc = sub.add_parser("accept", help="add a found site's feed to sources.json")
    p_acc.add_argument("domain")
    p_rej = sub.add_parser("reject", help="never suggest this site again")
    p_rej.add_argument("domain")
    p_disc = sub.add_parser("discover", help="find event feeds behind web pages")
    p_disc.add_argument("urls", nargs="+")
    args = parser.parse_args(argv)

    if args.cmd == "discover":
        from .discover import discover
        return discover(args.urls)

    config = load_json(ROOT / "config.json")
    with Store(args.db) as store:
        if args.cmd == "sql":
            return run_sql(store, args.query)
        if args.cmd in ("hunt", "candidates", "accept", "reject"):
            from . import hunt
            if args.cmd == "hunt":
                lines = hunt.hunt(store, config, DATA / "sources.json", DATA)
                text = "\n".join(lines) + "\n"
                print(text)
                if os.environ.get("GITHUB_STEP_SUMMARY"):       # shows on the Actions run page
                    with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
                        f.write(text)
                return 0
            if args.cmd == "candidates":
                print_rows(store.db.execute(
                    """SELECT domain, status, kind, upcoming, local, interesting, substr(sample, 1, 60) AS example
                       FROM candidates WHERE status NOT IN ('no-feed') ORDER BY status, interesting DESC"""))
                return 0
            if args.cmd == "accept":
                return hunt.accept(store, DATA / "sources.json", args.domain)
            return hunt.reject(store, args.domain)
        if args.cmd == "prune":
            print(f"Dropped {store.prune_cache(args.cache_days)} cached pages")
            return 0
        if args.cmd == "stats":
            stats(store)
            return 0
        if args.cmd in (None, "run"):
            scrape(store, config)
        export(store, config)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
