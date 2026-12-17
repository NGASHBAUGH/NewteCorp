"""Find machine-readable event feeds behind a web page.

    python -m pipeline discover https://some-venue.com/events [more urls...]

Fetches each page, looks for every feed pattern below, checks that each candidate
actually returns events, and prints a sources.json entry for the ones that work.

  direct .ics            the URL itself is an iCalendar feed
  links                  webcal://, *.ics, ?ical=1 links, Google "add to calendar" (cid=webcal...)
  Google Calendar embed  calendar.google.com/calendar/embed?src=ID -> public basic.ics
  Trumba                 spuds.js webName -> trumba.com/calendars/NAME.ics?events=1000
  The Events Calendar    WordPress plugin (tribe-events) -> ?ical=1
  Sugar Calendar         WordPress plugin -> /events/ics/
  Squarespace            events collection -> ?format=json ("scraper": "squarespace")
  JSON-LD                schema.org Event markup in the page ("scraper": "jsonld")

Nothing here is saved. Review the suggestions and paste the ones you want into data/sources.json.
"""
from __future__ import annotations

import html
import json
import re
import urllib.request
from dataclasses import dataclass
from datetime import date
from urllib.parse import quote, unquote, urljoin, urlparse

from .scrapers.base import USER_AGENT, robots_allowed

TIMEOUT = 25


@dataclass
class Candidate:
    kind: str
    url: str
    scraper: str = "ical"
    events: int = 0
    upcoming: int = 0
    note: str = ""


def fetch(url: str) -> tuple[str, str, str]:
    """Return (final_url, content_type, text). Refuses URLs the site's robots.txt disallows."""
    if not robots_allowed(url):
        raise PermissionError("disallowed by robots.txt")
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        body = r.read(8_000_000).decode(r.headers.get_content_charset() or "utf-8", errors="replace")
        return r.url, r.headers.get("content-type", ""), body


def _ics_counts(text: str) -> tuple[int, int]:
    if "BEGIN:VCALENDAR" not in text[:3000].upper():
        return 0, 0
    today = date.today().strftime("%Y%m%d")
    total = text.count("BEGIN:VEVENT")
    starts = re.findall(r"^DTSTART[^:\r\n]*:(\d{8})", text, re.M)
    # recurring series count as upcoming too: their DTSTART is often in the past
    upcoming = sum(s >= today for s in starts) + len(re.findall(r"^RRULE:", text, re.M))
    return total, min(upcoming, total)


def find_candidates(page_url: str, page: str) -> list[Candidate]:
    origin = "{0.scheme}://{0.netloc}".format(urlparse(page_url))
    low = page.lower()
    found: dict[str, Candidate] = {}

    def add(kind, url, scraper="ical", note=""):
        url = html.unescape(url).replace("\\/", "/").strip().rstrip("\\")
        if url.lower().startswith("webcal://"):
            url = "https://" + url[9:]
        url = urljoin(page_url, url)
        found.setdefault(url, Candidate(kind, url, scraper, note=note))

    # Links to feeds
    for m in re.finditer(r'cid=(webcal(?:%3A|:)[^"\'&\s<>]+)', page, re.I):
        add("google add-to-calendar link", unquote(m.group(1)))
    for m in re.finditer(r'["\'](webcal://[^"\'\s<>]+)', page, re.I):
        add("webcal link", m.group(1))
    for m in re.finditer(r'["\']([^"\'\s<>]+?\.ics(?:\?[^"\'\s<>]*)?)["\']', page, re.I):
        add(".ics link", m.group(1))
    for m in re.finditer(r'["\']([^"\'\s<>]+?[?&](?:amp;)?ical=1[^"\'\s<>]*)["\']', page, re.I):
        add("?ical=1 link", m.group(1))

    # Google Calendar embeds (one iframe can carry several src= calendars)
    for embed in re.findall(r'calendar\.google\.com/calendar/(?:u/\d+/)?embed\?([^"\'<>\s]+)', page, re.I):
        for cal_id in re.findall(r'(?:^|&|&amp;)src=([^&"\']+)', html.unescape(embed)):
            cal_id = unquote(cal_id)
            add("Google Calendar embed",
                f"https://calendar.google.com/calendar/ical/{quote(cal_id, safe='')}/public/basic.ics")

    # Trumba
    for name in set(re.findall(r'webName["\']?\s*[:=]\s*["\']([\w-]+)["\']', page)):
        add("Trumba calendar", f"https://www.trumba.com/calendars/{name}.ics?events=1000",
            note="events=1000 lifts Trumba's 200-event default")

    # WordPress event plugins
    if "tribe-events" in low or "tribe_events" in low:
        add("The Events Calendar (WordPress)", page_url.split("#")[0].split("?")[0] + "?ical=1")
        add("The Events Calendar (WordPress)", origin + "/events/?ical=1")
    if "sugar-calendar" in low:
        add("Sugar Calendar (WordPress)", origin + "/events/ics/")

    # Squarespace events collection
    if "squarespace" in low:
        add("Squarespace events page", page_url.split("#")[0].split("?")[0], scraper="squarespace")

    return list(found.values())


def check(c: Candidate) -> None:
    try:
        if c.scraper == "squarespace":
            _, _, body = fetch(c.url + "?format=json")
            data = json.loads(body)
            if "upcoming" not in data:
                c.note = "not an events collection"
                return
            c.upcoming = len(data["upcoming"])
            c.events = c.upcoming + len(data.get("past", []))
        else:
            _, _, body = fetch(c.url)
            c.events, c.upcoming = _ics_counts(body)
            if not c.events and "BEGIN:VCALENDAR" not in body[:3000].upper():
                c.note = c.note or "not a calendar feed"
    except Exception as exc:  # report and move on
        c.note = f"{type(exc).__name__}: {exc}"[:90]


def jsonld_events(page: str) -> int:
    n = 0
    for block in re.findall(r'<script[^>]+application/ld\+json[^>]*>(.*?)</script>', page, re.S | re.I):
        n += len(re.findall(r'"@type"\s*:\s*"(?:\w+)?Event"', block))
    return n


def suggest_id(c: Candidate, page_url: str) -> str:
    host = urlparse(page_url).netloc.removeprefix("www.").split(".")[0]
    m = re.search(r"trumba\.com/calendars/([\w-]+)", c.url)
    return f"{c.scraper}-{m.group(1) if m else host}"


def probe(page_url: str) -> tuple[str, list[Candidate]]:
    """Fetch a page and return (final_url, checked candidates). A page with schema.org
    Event markup becomes a "jsonld" candidate. Raises if the page can't be fetched."""
    final, _, page = fetch(page_url)
    if "BEGIN:VCALENDAR" in page[:3000].upper():
        c = Candidate("direct .ics", final)
        c.events, c.upcoming = _ics_counts(page)
        return final, [c]
    candidates = find_candidates(final, page)
    for c in candidates:
        check(c)
    if (n := jsonld_events(page)):
        candidates.append(Candidate("schema.org JSON-LD", final, "jsonld", events=n, upcoming=n,
                                    note="dates not checked until scraped"))
    return final, candidates


def pick_best(final: str, candidates: list[Candidate], prefer_scoped: bool = True) -> Candidate | None:
    """Choose the feed to suggest.

    prefer_scoped=True (discover, where you hand it an organizer's page): a feed scoped to
    this page (e.g. one organizer's ?ical=1) beats a site-wide one.
    prefer_scoped=False (hunt, which arrives through links to single events): the site's
    whole calendar beats one event's feed.
    Then a real feed beats JSON-LD, then the most upcoming events wins."""
    scope = final.split("#")[0].split("?")[0]
    working = [c for c in candidates if c.events]
    return max(working, key=lambda c: (prefer_scoped and c.url.startswith(scope),
                                       c.scraper != "jsonld", c.upcoming), default=None)


def source_entry(c: Candidate, page_url: str) -> dict:
    entry = {"id": suggest_id(c, page_url), "scraper": c.scraper, "enabled": True}
    entry["urls" if c.scraper == "jsonld" else "url"] = [c.url] if c.scraper == "jsonld" else c.url
    return entry


def discover(urls: list[str]) -> int:
    for page_url in urls:
        print(f"\n=== {page_url}")
        try:
            final, candidates = probe(page_url)
        except Exception as exc:
            print(f"  could not fetch: {exc}")
            continue
        if final != page_url:
            print(f"  (redirected to {final})")
        for c in sorted(candidates, key=lambda c: -c.upcoming):
            mark = "OK " if c.events else "-- "
            print(f"  {mark}{c.kind:32} {c.upcoming:4} upcoming / {c.events:4} total  {c.url}"
                  + (f"   ({c.note})" if c.note else ""))
        best = pick_best(final, candidates)
        if best:
            print("  suggested sources.json entry:\n    " + json.dumps(source_entry(best, final)))
        else:
            print("  nothing machine-readable here. Check whether the page embeds another site's calendar,"
                  " or whether the organizer lists events on Eventbrite, Meetup or Facebook instead.")
    return 0
