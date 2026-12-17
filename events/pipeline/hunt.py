"""Look for new local event sources: the self-expanding part of the scheduled refresh.

    python -m pipeline hunt            find, check and score new sites (auto-adds good ones)
    python -m pipeline candidates      list what has been found
    python -m pipeline accept DOMAIN   add a found site's feed to sources.json
    python -m pipeline reject DOMAIN   never suggest it again

Where candidate sites come from:
  1. Links in events we already have. County-calendar events often link to the venue's or
     organizer's own site. These need no API key.
  2. Web search, if BRAVE_SEARCH_API_KEY is set (Brave Search API). Queries come from
     config.json discovery.searchQueries x searchPlaces, a slice per run, rotating.

Each new site (one per domain) goes through the feed finder (discover.probe). If it has a
feed, the matching scraper reads it and the events are scored:
  upcoming     events in the next horizonMonths
  local        upcoming events within radiusMiles, or naming one of discovery.localPlaces
  interesting  local events in discovery.interestCategories (zouk, line dancing, dance, ...)

A site whose interesting count reaches discovery.autoAddMinInteresting, and whose events are
mostly local, is added to sources.json with "autoAdded": <date>. Everything else is kept in
data/candidates.json for review. Domains are re-checked after recheckDays.
"""
from __future__ import annotations

import json
import os
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

from .discover import pick_best, probe, source_entry
from .model import normalize
from .scrapers import SCRAPERS
from .scrapers.base import USER_AGENT
from .store import Store

BRAVE_URL = "https://api.search.brave.com/res/v1/web/search"


def domain_of(url: str) -> str:
    return urllib.parse.urlparse(url).netloc.lower().removeprefix("www.")


def _skipped(domain: str, skip: list[str]) -> bool:
    return any(domain == s or domain.endswith("." + s) or (s.endswith(".") and domain.startswith(s)) for s in skip)


def known_domains(sources: list[dict]) -> set[str]:
    out = set()
    for s in sources:
        for u in (s.get("urls") or ([s["url"]] if s.get("url") else [])):
            out.add(domain_of(u))
    return out


# ---------------------------------------------------------------- seeds
def seeds_from_events(store: Store) -> list[tuple[str, str]]:
    rows = store.db.execute("SELECT DISTINCT url FROM events WHERE url LIKE 'http%'").fetchall()
    return [(r["url"], "link in an event") for r in rows]


def search_queries(disc: dict, run_number: int) -> list[str]:
    """All query x place combinations, a rotating slice of maxSearchQueries per run."""
    combos = [q.replace("{place}", p) for p in disc.get("searchPlaces", []) for q in disc.get("searchQueries", [])]
    n = disc.get("maxSearchQueries", 20)
    if not combos or n <= 0:
        return []
    start = (run_number * n) % len(combos)
    return (combos[start:] + combos[:start])[:min(n, len(combos))]


def brave_search(query: str, key: str) -> list[str]:
    url = BRAVE_URL + "?" + urllib.parse.urlencode({"q": query, "count": 20, "country": "us"})
    req = urllib.request.Request(url, headers={"Accept": "application/json", "X-Subscription-Token": key,
                                               "User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=20) as r:
        data = json.loads(r.read().decode("utf-8"))
    return [res["url"] for res in (data.get("web") or {}).get("results", []) if res.get("url")]


def seeds_from_search(disc: dict, run_number: int) -> tuple[list[tuple[str, str]], list[str]]:
    key = os.environ.get("BRAVE_SEARCH_API_KEY", "").strip()
    if not key:
        return [], ["web search skipped: BRAVE_SEARCH_API_KEY is not set"]
    seeds, notes = [], []
    for q in search_queries(disc, run_number):
        try:
            seeds += [(u, f'search "{q}"') for u in brave_search(q, key)]
        except Exception as exc:
            notes.append(f'search "{q}" failed: {exc}')
    notes.append(f"web search: {len(search_queries(disc, run_number))} queries, {len(seeds)} results")
    return seeds, notes


# ---------------------------------------------------------------- scoring
def score(entry: dict, store: Store, config: dict, data_dir: Path) -> dict:
    """Run the suggested source once and count upcoming / local / interesting events."""
    disc = config["discovery"]
    cls = SCRAPERS[entry["scraper"]]
    raw = cls({**entry, "id": "candidate"}, data_dir, store, config).fetch()
    now = datetime.now(timezone.utc)
    horizon = now + timedelta(days=round(30.44 * config["horizonMonths"]))
    places = [p.lower() for p in disc.get("localPlaces", [])]
    interest = set(disc.get("interestCategories", []))
    upcoming = local = interesting = 0
    samples = []
    for r in raw:
        try:
            ev = normalize(r, "candidate", config)
        except ValueError:
            continue
        start = datetime.fromisoformat(ev["start"])
        if start < now or start > horizon:
            continue
        upcoming += 1
        d = ev["distanceMiles"]
        where = f"{ev['venue']['name']} {ev['venue']['address']} {ev['venue']['city']} {ev['title']}".lower()
        is_local = (d is not None and d <= config["radiusMiles"]) or (d is None and any(p in where for p in places))
        if not is_local:
            continue
        local += 1
        if ev["category"] in interest:
            interesting += 1
            if len(samples) < 4:
                samples.append(f"{ev['start'][:10]} {ev['title'][:60]}")
    return {"upcoming": upcoming, "local": local, "interesting": interesting, "samples": samples}


# ---------------------------------------------------------------- main
def hunt(store: Store, config: dict, sources_path: Path, data_dir: Path) -> list[str]:
    """Returns report lines (Markdown). Updates sources.json if anything is auto-added."""
    disc = config["discovery"]
    sources_doc = json.loads(sources_path.read_text(encoding="utf-8"))
    sources = sources_doc["sources"]
    known = known_domains(sources)
    skip = disc.get("skipDomains", [])
    recheck_before = (datetime.now(timezone.utc) - timedelta(days=disc.get("recheckDays", 90))).isoformat()
    run_number = store.db.execute("SELECT COUNT(DISTINCT substr(checked_at, 1, 10)) FROM candidates").fetchone()[0]

    search_seeds, notes = seeds_from_search(disc, run_number)
    seeds = seeds_from_events(store) + search_seeds

    # one URL per new domain, first seen wins
    picks: dict[str, tuple[str, str]] = {}
    for url, via in seeds:
        d = domain_of(url)
        if not d or d in known or _skipped(d, skip) or d in picks:
            continue
        row = store.db.execute("SELECT status, checked_at FROM candidates WHERE domain = ?", (d,)).fetchone()
        if row and (row["status"] in ("rejected", "added") or row["checked_at"] > recheck_before):
            continue
        picks[d] = (url, via)
    limit = disc.get("maxSitesPerRun", 40)
    todo = list(picks.items())[:limit]
    notes.append(f"{len(picks)} new sites to check, checking {len(todo)} this run")

    added, found = [], []
    for domain, (url, via) in todo:
        result = {"domain": domain, "found_via": via, "found_url": url, "status": "no-feed", "note": ""}
        try:
            best = None
            for page in dict.fromkeys([url, f"https://{domain}/"]):        # the linked page, then the homepage
                try:
                    final, cands = probe(page)
                except Exception as exc:
                    result["note"] = f"{type(exc).__name__}: {exc}"[:120]
                    continue
                best = pick_best(final, cands, prefer_scoped=False)
                if best:
                    break
            if best:
                entry = source_entry(best, final)
                result.update(feed_url=best.url, scraper=best.scraper, kind=best.kind)
                s = score(entry, store, config, data_dir)
                result.update(upcoming=s["upcoming"], local=s["local"], interesting=s["interesting"],
                              sample=" | ".join(s["samples"]), note="")
                result["status"] = "irrelevant" if s["local"] == 0 else "candidate"
                mostly_local = s["upcoming"] and s["local"] / s["upcoming"] >= disc.get("autoAddMinLocalShare", 0.5)
                threshold = disc.get("autoAddMinInteresting", 0)
                if threshold and s["interesting"] >= threshold and mostly_local:
                    entry["id"] = unique_id(entry["id"], sources)
                    entry["autoAdded"] = datetime.now().date().isoformat()
                    entry["notes"] = f"Auto-added by hunt: {s['interesting']} interesting / {s['local']} local / {s['upcoming']} upcoming. Found via {via}."
                    sources.append(entry)
                    known.add(domain)
                    result["status"] = "added"
                    added.append(entry["id"])
        except Exception as exc:
            result["note"] = f"{type(exc).__name__}: {exc}"[:120]
        store.record_candidate(result)
        found.append(result)

    if added:
        sources_path.write_text(json.dumps(sources_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    write_candidates_file(store, data_dir / "candidates.json")
    return report(found, added, notes)


def unique_id(base: str, sources: list[dict]) -> str:
    ids = {s["id"] for s in sources}
    out, n = base, 2
    while out in ids:
        out, n = f"{base}-{n}", n + 1
    return out


def write_candidates_file(store: Store, path: Path) -> None:
    rows = store.db.execute(
        """SELECT * FROM candidates WHERE status IN ('candidate', 'added')
           ORDER BY status = 'added' DESC, interesting DESC, local DESC""").fetchall()
    out = [{k: r[k] for k in r.keys()} for r in rows]
    path.write_text(json.dumps({"_comment": "Sites found by `python -m pipeline hunt` that have a feed with local events. "
                                "Add one with `python -m pipeline accept <domain>`, or hide it with `reject`.",
                                "candidates": out}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")


def report(found: list[dict], added: list[str], notes: list[str]) -> list[str]:
    lines = ["## Source hunt", ""] + [f"- {n}" for n in notes] + [""]
    if added:
        lines += [f"**Auto-added {len(added)} source(s):** " + ", ".join(f"`{a}`" for a in added), ""]
    useful = [f for f in found if f["status"] in ("candidate", "added")]
    if useful:
        lines += ["| Site | Status | Feed | Upcoming | Local | Interesting | Examples |", "|---|---|---|---|---|---|---|"]
        for f in sorted(useful, key=lambda f: -f.get("interesting", 0)):
            lines.append(f"| {f['domain']} | {f['status']} | {f.get('kind', '')} | {f.get('upcoming', 0)} | "
                         f"{f.get('local', 0)} | {f.get('interesting', 0)} | {f.get('sample', '')} |")
    other = len(found) - len(useful)
    lines += ["", f"{other} other site(s) checked: no feed, or nothing local."]
    return lines


def accept(store: Store, sources_path: Path, domain: str) -> int:
    row = store.db.execute("SELECT * FROM candidates WHERE domain = ?", (domain_of("https://" + domain),)).fetchone()
    if not row or not row["feed_url"]:
        print(f"No candidate with a feed for {domain}. See `python -m pipeline candidates`.")
        return 1
    doc = json.loads(sources_path.read_text(encoding="utf-8"))
    host = row["domain"].split(".")[0]
    entry = {"id": unique_id(f"{row['scraper']}-{host}", doc["sources"]), "scraper": row["scraper"], "enabled": True}
    entry["urls" if row["scraper"] == "jsonld" else "url"] = [row["feed_url"]] if row["scraper"] == "jsonld" else row["feed_url"]
    entry["notes"] = f"Accepted from hunt on {datetime.now().date().isoformat()} (found via {row['found_via']})."
    doc["sources"].append(entry)
    sources_path.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    store.set_candidate_status(row["domain"], "added")
    print(f"Added {entry['id']} to sources.json")
    return 0


def reject(store: Store, domain: str) -> int:
    d = domain_of("https://" + domain)
    store.record_candidate({"domain": d, "status": "rejected", "found_via": "manual", "found_url": "", "note": "rejected"})
    print(f"{d} will not be suggested again")
    return 0
