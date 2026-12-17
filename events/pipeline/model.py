"""Event model: normalizing, classifying, distance and dedupe helpers.

Every scraper returns plain dicts. `normalize()` turns those dicts into the
schema the page expects:

    {
      "id":          str,   # stable hash of title + start + venue
      "title":       str,
      "category":    str,   # one of config.json categories[].id
      "start":       str,   # ISO 8601 with UTC offset
      "end":         str | None,
      "allDay":      bool,  # start/end are local midnight / 23:59 when true
      "venue":       {"name": str, "address": str, "city": str, "lat": float | None, "lng": float | None},
      "distanceMiles": float | None,   # straight-line from config.home
      "price":       str,
      "url":         str,
      "description": str,
      "source":      str,   # sources.json id
      "sample":      bool,
      "sourceCreated":  str | None,  # organizer's created / last-modified times, UTC ISO
      "sourceModified": str | None
    }
"""
from __future__ import annotations

import hashlib
import math
import re
from datetime import datetime

EARTH_RADIUS_MI = 3958.8


def haversine_miles(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_RADIUS_MI * math.asin(math.sqrt(a))


def parse_dt(value: str | None) -> datetime | None:
    if not value:
        return None
    dt = datetime.fromisoformat(value)
    if dt.tzinfo is None:
        raise ValueError(f"Datetime needs a UTC offset (e.g. -08:00): {value!r}")
    return dt


def _matches(text: str, cat: dict) -> bool:
    return any(re.search(r"\b" + re.escape(kw.lower()) + r"\b", text) for kw in cat.get("keywords", []))


def classify(title: str, categories: list[dict], details: str = "") -> str:
    """Pick a category from keywords. The title is checked first, then the details,
    so "Snowshoe Tour ... with live music on the deck" doesn't outrank its own title.
    Within each pass, categories are tried in config order. No match -> 'other'."""
    for text in (title.lower(), details.lower()):
        for cat in categories:
            if _matches(text, cat):
                return cat["id"]
    return "other"


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def event_id(title: str, start: str, venue_name: str) -> str:
    key = f"{_slug(title)}|{start[:10]}|{_slug(venue_name)}"
    return hashlib.sha1(key.encode()).hexdigest()[:12]


def normalize(raw: dict, source_id: str, config: dict) -> dict:
    categories = config["categories"]
    valid_ids = {c["id"] for c in categories}

    title = (raw.get("title") or "").strip()
    if not title:
        raise ValueError("Event is missing a title")
    start = parse_dt(raw.get("start"))
    if start is None:
        raise ValueError(f"{title!r} is missing a start time")
    end = parse_dt(raw.get("end"))

    venue = raw.get("venue") or {}
    venue = {
        "name": venue.get("name", ""),
        "address": venue.get("address", ""),
        "city": venue.get("city", ""),
        "lat": venue.get("lat"),
        "lng": venue.get("lng"),
    }

    category = raw.get("category")
    if category not in valid_ids:
        category = classify(title, categories, raw.get("description", ""))

    home = config["home"]
    distance = None
    if venue["lat"] is not None and venue["lng"] is not None:
        distance = round(haversine_miles(home["lat"], home["lng"], venue["lat"], venue["lng"]), 1)

    return {
        "id": raw.get("id") or event_id(title, start.isoformat(), venue["name"]),
        "title": title,
        "category": category,
        "start": start.isoformat(),
        "end": end.isoformat() if end else None,
        "allDay": bool(raw.get("allDay", False)),
        "venue": venue,
        "distanceMiles": distance,
        "price": raw.get("price", ""),
        "url": raw.get("url", ""),
        "description": raw.get("description", ""),
        "source": source_id,
        "sample": bool(raw.get("sample", False)),
        "sourceCreated": raw.get("sourceCreated"),
        "sourceModified": raw.get("sourceModified"),
    }



def _venue_key(name: str) -> str:
    name = re.sub(r"^the\s+", "", (name or "").lower().strip())
    return re.sub(r"[^a-z0-9]+", "", name)


_STOP = {"the", "a", "an", "and", "at", "in", "of", "with", "for", "on", "w", "ft", "feat", "presented", "by"}


def _tokens(title: str) -> list[str]:
    return [t for t in re.findall(r"[a-z0-9]+", title.lower()) if t not in _STOP]


def same_event_title(a: str, b: str) -> bool:
    """Do two titles at the same venue and time name the same event?
    Yes if one title's words are a subset of the other's ("Donation Day Parade" /
    "143rd Donation Day Parade"), or if they're broadly similar and start with the same
    word ("Count Basie Orchestra - Grass Valley" / "Count Basie Orchestra at The Center").
    "Full Moon Snowshoe Tour" vs "Sunset Snowshoe Tour" are different tours, so they aren't merged."""
    from difflib import SequenceMatcher
    ta, tb = _tokens(a), _tokens(b)
    if not ta or not tb:
        return False
    if set(ta) <= set(tb) or set(tb) <= set(ta):
        return True
    return ta[0] == tb[0] and SequenceMatcher(None, " ".join(ta), " ".join(tb)).ratio() >= 0.6


def merge_same_slot(events: list[dict]) -> list[dict]:
    """Collapse listings of one event into one.

    Two listings are the same event when they're at the same venue on the same local
    day, their titles match (same_event_title), and they start at the same time or
    one of them is all-day (date-only sources like Movita don't give a time).
    Calendars often list one show twice ("Count Basie Orchestra - Grass Valley" and
    "Count Basie Orchestra at The Center for the Arts"), and two feeds can title the
    same dance differently.

    The kept listing is the first timed one in input order (sources.json priority),
    else the first. Blank fields are filled from the others, their sources are added,
    and their titles go in alsoListedAs. Events without a venue name are never merged.
    Output keeps the input order.
    """
    order = {id(e): i for i, e in enumerate(events)}
    slots: dict[tuple, list[dict]] = {}
    absorbed: set[int] = set()
    # timed listings first, so an all-day duplicate folds into the one with a start time
    for ev in sorted(events, key=lambda e: bool(e.get("allDay"))):
        venue = _venue_key(ev["venue"]["name"])
        if not venue:
            continue
        slot = slots.setdefault((ev["start"][:10], venue), [])
        first = next((k for k in slot
                      if (k["start"] == ev["start"] or k.get("allDay") or ev.get("allDay"))
                      and same_event_title(k["title"], ev["title"])), None)
        if first is None:
            slot.append(ev)
            continue
        absorbed.add(id(ev))
        for field in ("url", "description", "price"):
            if not first.get(field) and ev.get(field):
                first[field] = ev[field]
        if first["category"] == "other" and ev["category"] != "other":
            first["category"] = ev["category"]
        first["sources"] = sorted(set(first.get("sources", [])) | set(ev.get("sources", [])))
        first.setdefault("alsoListedAs", []).append(ev["title"])
    return sorted((e for e in events if id(e) not in absorbed), key=lambda e: order[id(e)])
