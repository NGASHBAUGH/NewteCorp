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


def classify(text: str, categories: list[dict]) -> str:
    """Pick the first category whose keywords appear in the text, else 'other'."""
    lowered = text.lower()
    for cat in categories:
        for kw in cat.get("keywords", []):
            if re.search(r"\b" + re.escape(kw.lower()) + r"\b", lowered):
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
        category = classify(f"{title} {raw.get('description', '')}", categories)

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

