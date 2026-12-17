"""schema.org Event markup (JSON-LD) on web pages.

Many venue sites, ticketing pages and aggregators embed their events as
<script type="application/ld+json"> for search engines. This reads it from one
or more pages. sources.json entry:

    { "id": "jsonld-movita", "scraper": "jsonld", "enabled": true,
      "urls": ["https://movita.live/events/grass-valley", "https://movita.live/events/reno"],
      "category": null, "include": [], "exclude": ["hotel pack"],   # same optional filters as ical
      "details": true }    # also read each event's own page (same site only) for fields the list
                           # leaves out, e.g. performers (which mark concerts) and end dates

Handles Event and its subtypes (MusicEvent, DanceEvent, ...), events nested in ItemList
or @graph, date-only start dates (stored as all-day), Place/PostalAddress/geo locations,
offers -> price, and eventStatus Cancelled (skipped). If any listed page fails to load,
the whole source fails for that run, so its events aren't wrongly flagged as cancelled.
"""
from __future__ import annotations

import json
import re
import time
from datetime import datetime, timezone
from urllib.parse import urljoin, urlparse

from ..model import classify
from ..tz import get_tz
from .base import Scraper
from .ical import clean_description, clean_text

LD_RE = re.compile(r'<script[^>]+application/ld\+json[^>]*>(.*?)</script>', re.S | re.I)
MUSIC_TYPES = {"MusicEvent", "MusicGroup", "MusicRecording"}
MAX_DETAILS = 200          # detail pages fetched per run, at most
DETAIL_DELAY = 0.5         # seconds between uncached detail fetches: be polite


def _types(node: dict) -> set[str]:
    t = node.get("@type", [])
    return {x.split("/")[-1] for x in (t if isinstance(t, list) else [t]) if isinstance(x, str)}


def find_events(node) -> list[dict]:
    """Every dict whose @type is Event or a subtype, anywhere in a JSON-LD document."""
    out = []
    if isinstance(node, list):
        for x in node:
            out += find_events(x)
    elif isinstance(node, dict):
        if any(t.endswith("Event") for t in _types(node)):
            out.append(node)
            return out
        for key in ("@graph", "itemListElement", "item", "mainEntity", "subEvent", "event", "events"):
            if key in node:
                out += find_events(node[key])
    return out


def events_in_html(page: str) -> list[dict]:
    out = []
    for block in LD_RE.findall(page):
        try:
            out += find_events(json.loads(block.strip()))
        except json.JSONDecodeError:
            # some sites emit trailing commas or raw newlines inside strings
            try:
                out += find_events(json.loads(re.sub(r",\s*([}\]])", r"\1", block.strip()), strict=False))
            except json.JSONDecodeError:
                continue
    return out


def _dt(value, home_tz) -> tuple[datetime | None, bool]:
    """Return (aware datetime, date_only)."""
    if not isinstance(value, str) or not value.strip():
        return None, False
    v = value.strip().replace("Z", "+00:00")
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
        return datetime.fromisoformat(v).replace(tzinfo=home_tz), True
    try:
        dt = datetime.fromisoformat(v)
    except ValueError:
        return None, False
    return (dt if dt.tzinfo else dt.replace(tzinfo=home_tz)), False


def _text(v) -> str:
    if isinstance(v, list):
        v = v[0] if v else ""
    if isinstance(v, dict):
        v = v.get("name") or v.get("@id") or ""
    return clean_text(str(v or ""))


def _location(loc) -> dict:
    if isinstance(loc, list):
        loc = next((l for l in loc if isinstance(l, dict) and "VirtualLocation" not in _types(l)), loc[0] if loc else {})
    if isinstance(loc, str):
        return {"name": clean_text(loc), "address": "", "city": "", "lat": None, "lng": None}
    loc = loc or {}
    addr = loc.get("address") or {}
    if isinstance(addr, str):
        address, city = clean_text(addr), ""
    else:
        locality, region = _text(addr.get("addressLocality")), _text(addr.get("addressRegion"))
        city = ", ".join(p for p in (locality, region) if p)
        line2 = " ".join(p for p in (city, _text(addr.get("postalCode"))) if p)
        address = ", ".join(p for p in (_text(addr.get("streetAddress")), line2) if p)
    geo = loc.get("geo") or {}
    try:
        lat, lng = float(geo.get("latitude")), float(geo.get("longitude"))
    except (TypeError, ValueError):
        lat = lng = None
    return {"name": _text(loc.get("name")), "address": address, "city": city, "lat": lat, "lng": lng}


def _price(offers) -> str:
    offers = offers if isinstance(offers, list) else [offers] if offers else []
    prices = []
    for o in offers:
        if not isinstance(o, dict):
            continue
        for key in ("price", "lowPrice"):
            p = o.get(key)
            if p not in (None, ""):
                try:
                    p = float(p)
                    prices.append(0.0 if p == 0 else p)
                except (TypeError, ValueError):
                    pass
    if not prices:
        return ""
    low = min(prices)
    return "Free" if low == 0 else (f"${low:g}" if len(set(prices)) == 1 else f"From ${low:g}")


def parse_events(nodes: list[dict], *, base_url: str, home_tz, feed: dict, categories: list[dict]) -> list[dict]:
    include = [k.lower() for k in feed.get("include", [])]
    exclude = [k.lower() for k in feed.get("exclude", [])]
    out = []
    for n in nodes:
        if "cancelled" in str(n.get("eventStatus", "")).lower():
            continue
        title = _text(n.get("name"))
        start, date_only = _dt(n.get("startDate"), home_tz)
        if not title or not start:
            continue
        end, _ = _dt(n.get("endDate"), home_tz)
        if date_only:
            # date-only: an all-day event ending 23:59 on its last day (endDate is inclusive here)
            end = (end or start).replace(hour=23, minute=59)
        venue = _location(n.get("location"))
        description = clean_description(_text(n.get("description")) if not isinstance(n.get("description"), str)
                                        else n["description"])
        performers = n.get("performer") or []
        performers = performers if isinstance(performers, list) else [performers]
        is_music = bool(_types(n) & MUSIC_TYPES) or any(
            isinstance(p, dict) and _types(p) & MUSIC_TYPES for p in performers)

        haystack = f"{title} {description} {venue['name']} {venue['city']}".lower()
        if include and not any(k in haystack for k in include):
            continue
        if exclude and any(k in haystack for k in exclude):
            continue
        category = feed.get("category") or classify(
            title, categories, f"{description} {'live music' if is_music else ''}")

        out.append({
            "title": title,
            "start": start.isoformat(),
            "end": end.isoformat() if end else None,
            "allDay": date_only,
            "venue": venue,
            "url": urljoin(base_url, _text(n.get("url")) or "") if n.get("url") else base_url,
            "description": description,
            "category": category,
            "price": _price(n.get("offers")),
        })
    return out


def _deep_merge(base: dict, extra: dict) -> dict:
    """extra's fields win, but nested dicts (location -> address) merge instead of replacing,
    so a detail page's partial address doesn't drop the list page's region."""
    out = dict(base)
    for k, v in extra.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _deep_merge(out[k], v)
        elif v not in (None, "", [], {}):
            out[k] = v
    return out


class JsonLdScraper(Scraper):
    def fetch(self) -> list[dict]:
        urls = self.source.get("urls") or ([self.source["url"]] if self.source.get("url") else [])
        if not urls:
            raise ValueError('jsonld source needs "urls" (or "url")')
        home_tz = get_tz(self.config["home"].get("timezone", "America/Los_Angeles")) or timezone.utc
        out, seen = [], set()
        details_left = MAX_DETAILS if self.source.get("details") else 0
        for url in urls:
            page = self.get(url, max_age_hours=self.source.get("cacheHours", 6))
            nodes = events_in_html(page)
            if details_left:
                nodes, details_left = self._with_details(nodes, url, details_left)
            for ev in parse_events(nodes, base_url=url, home_tz=home_tz,
                                   feed=self.source, categories=self.config["categories"]):
                key = (ev["title"], ev["start"], ev["venue"]["name"])   # city pages overlap (e.g. Tahoe/Truckee)
                if key not in seen:
                    seen.add(key)
                    out.append(ev)
        return out

    def _with_details(self, nodes: list[dict], page_url: str, budget: int) -> tuple[list[dict], int]:
        """Merge each event's own page's JSON-LD over its list entry. Same host only.
        Detail pages are cached for a week: they change less than the lists."""
        host = urlparse(page_url).netloc
        merged = []
        for n in nodes:
            link = urljoin(page_url, _text(n.get("url"))) if n.get("url") else ""
            if budget and link and urlparse(link).netloc == host and link != page_url:
                cached = self.store.get_page(link, 24 * 7)
                try:
                    detail_page = cached if cached is not None else self.get(link, max_age_hours=24 * 7)
                    if cached is None:
                        budget -= 1
                        time.sleep(DETAIL_DELAY)
                    detail = events_in_html(detail_page)
                    if detail:
                        n = _deep_merge(n, detail[0])
                except Exception:
                    pass   # a missing detail page just means less detail
            merged.append(n)
        return merged, budget
