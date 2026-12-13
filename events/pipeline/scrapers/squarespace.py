"""Squarespace events pages (any site whose events page is a Squarespace "Events" collection).

Squarespace serves every collection as JSON when you add ?format=json, so this reads
structured data and doesn't parse HTML. sources.json entry:

    { "id": "squarespace-sierrathread", "scraper": "squarespace", "enabled": true,
      "url": "https://www.sierrathread.com/events",
      "category": null, "include": [], "exclude": [] }      # same optional filters as ical
"""
from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from urllib.parse import urljoin

from ..model import classify
from ..tz import get_tz
from .base import Scraper
from .ical import clean_description, clean_text

# Squarespace fills unset map pins with this lower-Manhattan default
PLACEHOLDER_PIN = (40.7207559, -74.0007613)


def _ms(value) -> datetime | None:
    return datetime.fromtimestamp(value / 1000, tz=timezone.utc) if isinstance(value, (int, float)) else None


def _coords(loc: dict) -> tuple[float | None, float | None]:
    for lat_key, lng_key in (("markerLat", "markerLng"), ("mapLat", "mapLng")):
        lat, lng = loc.get(lat_key), loc.get(lng_key)
        if isinstance(lat, (int, float)) and isinstance(lng, (int, float)):
            if abs(lat - PLACEHOLDER_PIN[0]) < 1e-4 and abs(lng - PLACEHOLDER_PIN[1]) < 1e-4:
                continue
            return lat, lng
    return None, None


def parse_items(items: list[dict], *, base_url: str, home_tz, feed: dict, categories: list[dict]) -> list[dict]:
    include = [k.lower() for k in feed.get("include", [])]
    exclude = [k.lower() for k in feed.get("exclude", [])]
    out = []
    for it in items:
        start = _ms(it.get("startDate"))
        title = clean_text(it.get("title") or "")
        if not start or not title:
            continue
        end = _ms(it.get("endDate"))
        loc = it.get("location") or {}
        line2 = loc.get("addressLine2") or ""                    # "Grass Valley, CA, 95945"
        m = re.match(r"\s*([^,]+),\s*([A-Z]{2})\b", line2)
        city = f"{m.group(1).strip()}, {m.group(2)}" if m else line2.split(",")[0].strip()
        address = ", ".join(p for p in (loc.get("addressLine1"), line2) if p)
        lat, lng = _coords(loc)
        description = clean_description(it.get("excerpt") or "")

        haystack = f"{title} {description} {loc.get('addressTitle', '')} {' '.join(it.get('tags') or [])}".lower()
        if include and not any(k in haystack for k in include):
            continue
        if exclude and any(k in haystack for k in exclude):
            continue

        out.append({
            "title": title,
            "start": start.astimezone(home_tz).isoformat(),
            "end": end.astimezone(home_tz).isoformat() if end else None,
            "venue": {"name": clean_text(loc.get("addressTitle") or ""), "address": address,
                      "city": city, "lat": lat, "lng": lng},
            "url": urljoin(base_url, it.get("fullUrl") or ""),
            "description": description,
            "category": feed.get("category") or classify(
                title, categories, f"{description} {' '.join((it.get('tags') or []) + (it.get('categories') or []))}"),
            "price": "",
            "sourceCreated": (_ms(it.get("addedOn")) or None) and _ms(it.get("addedOn")).isoformat(),
            "sourceModified": (_ms(it.get("updatedOn")) or None) and _ms(it.get("updatedOn")).isoformat(),
        })
    return out


class SquarespaceScraper(Scraper):
    def fetch(self) -> list[dict]:
        url = self.source.get("url", "").strip().split("?")[0]
        if not url:
            raise ValueError('squarespace source needs a "url"')
        data = json.loads(self.get(url + "?format=json", max_age_hours=self.source.get("cacheHours", 6)))
        if "upcoming" not in data:
            raise ValueError(f"{url} is not a Squarespace events collection (no 'upcoming' key)")
        home_tz = get_tz(self.config["home"].get("timezone", "America/Los_Angeles")) or timezone.utc
        return parse_items(data["upcoming"], base_url=url, home_tz=home_tz,
                           feed=self.source, categories=self.config["categories"])
