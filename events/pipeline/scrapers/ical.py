"""iCalendar (.ics) feed scraper. Standard library only.

One sources.json entry per feed, so a feed that fails to download can't make
another feed's events look cancelled:

    {
      "id": "ical-some-studio",        unique source id
      "scraper": "ical",
      "enabled": true,
      "url": "https://.../calendar.ics",   webcal:// works too
      "category": "zouk",              optional: force a category for every event
      "venue": {                       optional: defaults for events that don't say where they are
        "name": "Studio", "city": "Sacramento, CA", "lat": 38.58, "lng": -121.49
      },
      "include": ["zouk", "social"],   optional: keep only events mentioning one of these
      "exclude": ["private", "closed"],optional: drop events mentioning any of these
      "link": "https://studio.example/events"   optional: fallback URL when an event has none
    }

Supported: line folding, TZID / UTC / floating / all-day times, DTEND or DURATION,
RRULE (DAILY, WEEKLY, MONTHLY, YEARLY with INTERVAL, COUNT, UNTIL, BYDAY incl. 2TU / -1FR,
BYMONTHDAY, BYMONTH, BYSETPOS), EXDATE, RDATE, RECURRENCE-ID overrides, GEO,
STATUS:CANCELLED and private events (skipped), and text escapes.
"""
from __future__ import annotations

import calendar
import html
import re
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone, tzinfo

from ..model import classify
from ..tz import get_tz
from .base import Scraper

MAX_PERIODS = 10_000          # guards against runaway rules (e.g. daily since 1990)
DESCRIPTION_CHARS = 280
WEEKDAYS = {"MO": 0, "TU": 1, "WE": 2, "TH": 3, "FR": 4, "SA": 5, "SU": 6}


# ---------------------------------------------------------------- parsing
@dataclass
class Prop:
    value: str
    params: dict[str, str]


@dataclass
class VEvent:
    props: dict[str, list[Prop]] = field(default_factory=dict)

    def get(self, name: str) -> Prop | None:
        vals = self.props.get(name)
        return vals[0] if vals else None

    def text(self, name: str) -> str:
        p = self.get(name)
        return unescape(p.value) if p else ""

    def all(self, name: str) -> list[Prop]:
        return self.props.get(name, [])


def unfold(text: str) -> list[str]:
    text = text.lstrip("﻿").replace("\r\n", "\n").replace("\r", "\n")
    return re.sub(r"\n[ \t]", "", text).split("\n")


def _split_unquoted(s: str, sep: str) -> list[str]:
    out, buf, quoted = [], [], False
    for ch in s:
        if ch == '"':
            quoted = not quoted
        if ch == sep and not quoted:
            out.append("".join(buf))
            buf = []
        else:
            buf.append(ch)
    out.append("".join(buf))
    return out


def parse_line(line: str) -> tuple[str, dict[str, str], str] | None:
    quoted = False
    for i, ch in enumerate(line):
        if ch == '"':
            quoted = not quoted
        elif ch == ":" and not quoted:
            head, value = line[:i], line[i + 1:]
            break
    else:
        return None
    parts = _split_unquoted(head, ";")
    params = {}
    for p in parts[1:]:
        if "=" in p:
            k, v = p.split("=", 1)
            params[k.upper()] = v.strip('"')
    return parts[0].upper(), params, value


def unescape(s: str) -> str:
    return re.sub(r"\\([\\;,nN])", lambda m: "\n" if m.group(1) in "nN" else m.group(1), s)


def parse_calendar(text: str) -> tuple[dict[str, str], list[VEvent]]:
    """Return (calendar-level properties, VEVENTs). Nested components like VALARM are ignored."""
    cal_props: dict[str, str] = {}
    events: list[VEvent] = []
    stack: list[str] = []
    current: VEvent | None = None
    for line in unfold(text):
        if not line.strip():
            continue
        parsed = parse_line(line)
        if not parsed:
            continue
        name, params, value = parsed
        if name == "BEGIN":
            stack.append(value.upper())
            if value.upper() == "VEVENT":
                current = VEvent()
            continue
        if name == "END":
            if stack and stack[-1] == "VEVENT" and current is not None:
                events.append(current)
                current = None
            if stack:
                stack.pop()
            continue
        if stack and stack[-1] == "VEVENT" and current is not None:
            current.props.setdefault(name, []).append(Prop(value, params))
        elif stack == ["VCALENDAR"]:
            cal_props[name] = value
    return cal_props, events


# ---------------------------------------------------------------- times
def parse_dt(value: str, params: dict[str, str], default_tz: tzinfo) -> tuple[datetime, bool]:
    """Return (aware datetime, is_all_day)."""
    value = value.strip()
    if params.get("VALUE", "").upper() == "DATE" or re.fullmatch(r"\d{8}", value):
        d = datetime.strptime(value[:8], "%Y%m%d")
        return d.replace(tzinfo=default_tz), True
    if value.endswith("Z"):
        return datetime.strptime(value[:-1][:15], "%Y%m%dT%H%M%S").replace(tzinfo=timezone.utc), False
    tz = get_tz(params.get("TZID")) or default_tz
    fmt = "%Y%m%dT%H%M%S" if len(value) >= 15 else "%Y%m%dT%H%M"
    return datetime.strptime(value[:15], fmt).replace(tzinfo=tz), False


def parse_duration(value: str) -> timedelta | None:
    m = re.fullmatch(r"([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?", value.strip())
    if not m:
        return None
    sign, w, d, h, mi, s = m.groups()
    td = timedelta(weeks=int(w or 0), days=int(d or 0), hours=int(h or 0), minutes=int(mi or 0), seconds=int(s or 0))
    return -td if sign == "-" else td


def instants(prop_list: list[Prop], default_tz: tzinfo) -> set[datetime]:
    """EXDATE/RDATE values (may be comma-separated, may repeat) as UTC instants."""
    out = set()
    for p in prop_list:
        if p.params.get("VALUE", "").upper() == "PERIOD":
            continue
        for v in p.value.split(","):
            if v.strip():
                out.add(parse_dt(v, p.params, default_tz)[0].astimezone(timezone.utc))
    return out


def _utc(dt: datetime) -> datetime:
    return dt.astimezone(timezone.utc)


# ---------------------------------------------------------------- recurrence
def _parse_byday(s: str | None) -> list[tuple[int | None, int]]:
    out = []
    for part in (s or "").split(","):
        m = re.fullmatch(r"([+-]?\d{1,2})?(MO|TU|WE|TH|FR|SA|SU)", part.strip().upper())
        if m:
            out.append((int(m.group(1)) if m.group(1) else None, WEEKDAYS[m.group(2)]))
    return out


def _ints(s: str | None) -> list[int]:
    return [int(x) for x in (s or "").split(",") if x.strip().lstrip("+-").isdigit()]


def _month_days(y: int, m: int, base: date, byday, bymonthday, bysetpos) -> list[date]:
    ndays = calendar.monthrange(y, m)[1]
    if byday:
        days: set[int] = set()
        for ordinal, wd in byday:
            matches = [d for d in range(1, ndays + 1) if date(y, m, d).weekday() == wd]
            if ordinal is None:
                days.update(matches)
            elif 1 <= abs(ordinal) <= len(matches):
                days.add(matches[ordinal - 1 if ordinal > 0 else ordinal])
        if bymonthday:
            wanted = {d if d > 0 else ndays + d + 1 for d in bymonthday}
            days &= wanted
    elif bymonthday:
        days = {d if d > 0 else ndays + d + 1 for d in bymonthday}
        days = {d for d in days if 1 <= d <= ndays}
    else:
        days = {base.day} if base.day <= ndays else set()   # RFC 5545: skip months without that day
    result = sorted(date(y, m, d) for d in days)
    if bysetpos:
        picked = []
        for pos in bysetpos:
            if 1 <= abs(pos) <= len(result):
                picked.append(result[pos - 1 if pos > 0 else pos])
        result = sorted(set(picked))
    return result


def _periods(rule: dict[str, str], base: datetime):
    """Yield lists of naive local datetimes, one list per period, in order."""
    freq = rule.get("FREQ", "").upper()
    interval = max(1, int(rule.get("INTERVAL", "1") or 1))
    byday = _parse_byday(rule.get("BYDAY"))
    bymonthday = _ints(rule.get("BYMONTHDAY"))
    bymonth = _ints(rule.get("BYMONTH"))
    bysetpos = _ints(rule.get("BYSETPOS"))
    t = base.time()
    combine = lambda d: datetime.combine(d, t)

    if freq == "DAILY":
        d = base.date()
        for _ in range(MAX_PERIODS):
            ok = (not byday or d.weekday() in {wd for _, wd in byday}) and (not bymonth or d.month in bymonth)
            yield [combine(d)] if ok else []
            d += timedelta(days=interval)

    elif freq == "WEEKLY":
        wkst = WEEKDAYS.get(rule.get("WKST", "MO").upper(), 0)
        week = base.date() - timedelta(days=(base.weekday() - wkst) % 7)
        wds = sorted({wd for _, wd in byday} or {base.weekday()}, key=lambda wd: (wd - wkst) % 7)
        for _ in range(MAX_PERIODS):
            yield [combine(week + timedelta(days=(wd - wkst) % 7)) for wd in wds]
            week += timedelta(weeks=interval)

    elif freq in ("MONTHLY", "YEARLY"):
        y, m = base.year, base.month
        step = interval if freq == "MONTHLY" else 12 * interval
        months = bymonth if (freq == "YEARLY" and bymonth) else None
        for _ in range(MAX_PERIODS):
            if months:   # YEARLY with BYMONTH: every listed month of this year
                batch = []
                for mm in sorted(months):
                    batch += _month_days(y, mm, base.date(), byday, bymonthday, bysetpos)
                yield [combine(d) for d in batch]
            elif not bymonth or m in bymonth:
                yield [combine(d) for d in _month_days(y, m, base.date(), byday, bymonthday, bysetpos)]
            else:
                yield []
            total = y * 12 + (m - 1) + step
            y, m = divmod(total, 12)
            m += 1
    # Other frequencies (HOURLY, etc.) aren't useful for events: no expansion.


def expand(start: datetime, rrule: str, until_tz: tzinfo, window_start: datetime,
           window_end: datetime) -> list[datetime]:
    """Occurrence starts (aware) of an RRULE, from window_start to window_end.

    COUNT is counted from DTSTART, as the RFC requires, even for occurrences before the window."""
    rule = {}
    for part in rrule.split(";"):
        if "=" in part:
            k, v = part.split("=", 1)
            rule[k.strip().upper()] = v.strip()
    count = int(rule["COUNT"]) if rule.get("COUNT", "").isdigit() else None
    until = None
    if rule.get("UNTIL"):
        u = rule["UNTIL"]
        if re.fullmatch(r"\d{8}", u):
            until = datetime.strptime(u, "%Y%m%d").replace(hour=23, minute=59, second=59, tzinfo=until_tz)
        else:
            until = parse_dt(u, {}, until_tz)[0]

    tz = start.tzinfo
    base = start.replace(tzinfo=None)
    out: list[datetime] = []
    n = 0
    for batch in _periods(rule, base):
        for naive in batch:
            if naive < base:
                continue
            occ = naive.replace(tzinfo=tz)
            if until and _utc(occ) > _utc(until):
                return out
            n += 1
            if count is not None and n > count:
                return out
            if _utc(occ) > _utc(window_end):
                return out
            if _utc(occ) >= _utc(window_start):
                out.append(occ)
    return out


# ---------------------------------------------------------------- locations
STATE_RE = re.compile(r"^([A-Z]{2})(?:\s+\d{5}(?:-\d{4})?)?$")
CITY_STATE_ZIP_RE = re.compile(r"^(.+?)\s+([A-Z]{2})\s+\d{5}(?:-\d{4})?$")
COUNTRY = {"usa", "us", "united states", "united states of america"}
PLACEHOLDER_LOCATIONS = {"tba", "tbd", "to be announced", "to be determined", "see description", "various", "n/a"}


def split_location(loc: str) -> dict:
    """'Venue, 123 Main St, Grass Valley, CA 95945, USA' ->
    {name: 'Venue', address: '123 Main St, Grass Valley, CA 95945', city: 'Grass Valley, CA'}."""
    parts = [p.strip() for p in loc.replace("\n", ",").split(",") if p.strip()]
    while parts and parts[-1].lower() in COUNTRY:
        parts.pop()
    if not parts:
        return {"name": "", "address": "", "city": ""}
    for i in range(len(parts) - 1, -1, -1):
        m = STATE_RE.match(parts[i])
        if m and i >= 1:
            has_name = i >= 2 and not parts[0][:1].isdigit()
            return {"name": parts[0] if has_name else "",
                    "address": ", ".join(parts[1:] if has_name else parts),
                    "city": f"{parts[i - 1]}, {m.group(1)}"}
        m = CITY_STATE_ZIP_RE.match(parts[i])
        if m:
            has_name = i >= 1 and not parts[0][:1].isdigit()
            return {"name": parts[0] if has_name else "",
                    "address": ", ".join(parts[1:] if has_name else parts),
                    "city": f"{m.group(1)}, {m.group(2)}"}
    # No state: "Venue, 12615 Charles Drive, Grass Valley" -> the part after the street is the city
    street = next((i for i, p in enumerate(parts) if p[:1].isdigit()), None)
    if street is not None and street + 1 < len(parts):
        return {"name": ", ".join(parts[:street]), "address": ", ".join(parts[street:]),
                "city": parts[street + 1]}
    return {"name": parts[0], "address": ", ".join(parts[1:]), "city": ""}


def clean_text(s: str, keep_breaks: bool = False) -> str:
    """Titles and locations sometimes carry HTML (<br>, &amp;). Line breaks become ', ' when kept."""
    s = re.sub(r"<br\s*/?>|</p>|</div>", "\n" if keep_breaks else " ", s, flags=re.I)
    s = html.unescape(re.sub(r"<[^>]+>", "", s))
    if keep_breaks:
        s = ", ".join(p.strip(" ,") for p in s.split("\n") if p.strip(" ,"))
    return re.sub(r"[ \t]+", " ", s).strip()


def clean_description(s: str) -> str:
    s = re.sub(r"<br\s*/?>|</p>", " ", s, flags=re.I)
    s = html.unescape(re.sub(r"<[^>]+>", "", s))
    s = re.sub(r"\s+", " ", s).strip()
    return s if len(s) <= DESCRIPTION_CHARS else s[: DESCRIPTION_CHARS - 1].rsplit(" ", 1)[0] + "…"


# ---------------------------------------------------------------- feed -> raw events
def events_from_ics(text: str, *, window_start: datetime, window_end: datetime, default_tz: tzinfo,
                    feed: dict | None = None, categories: list[dict] | None = None) -> list[dict]:
    feed = feed or {}
    cal, vevents = parse_calendar(text)
    tz = get_tz(cal.get("X-WR-TIMEZONE")) or default_tz
    include = [k.lower() for k in feed.get("include", [])]
    exclude = [k.lower() for k in feed.get("exclude", [])]
    feed_venue = feed.get("venue") or {}

    # Overrides of single occurrences: (UID, original start) -> VEvent
    overrides: dict[tuple[str, datetime], VEvent] = {}
    masters: list[VEvent] = []
    for ve in vevents:
        rid = ve.get("RECURRENCE-ID")
        if rid:
            overrides[(ve.text("UID"), _utc(parse_dt(rid.value, rid.params, tz)[0]))] = ve
        else:
            masters.append(ve)

    out: list[dict] = []

    def emit(ve: VEvent, start: datetime, all_day: bool, duration: timedelta | None) -> None:
        if ve.text("STATUS").upper() == "CANCELLED":
            return
        if ve.text("CLASS").upper() in ("PRIVATE", "CONFIDENTIAL"):
            return
        end = start + duration if duration else None
        if _utc(end or start) < _utc(window_start) or _utc(start) > _utc(window_end):
            return
        title = clean_text(ve.text("SUMMARY"))
        if not title:
            return
        location = clean_text(ve.text("LOCATION"), keep_breaks=True)
        if location.strip(" .").lower() in PLACEHOLDER_LOCATIONS:
            location = ""
        description = clean_description(ve.text("DESCRIPTION"))
        haystack = f"{title} {description} {location} {ve.text('CATEGORIES')}".lower()
        if include and not any(k in haystack for k in include):
            return
        if exclude and any(k in haystack for k in exclude):
            return

        venue = split_location(location) if location else {"name": "", "address": "", "city": ""}
        venue = {
            "name": venue["name"] or feed_venue.get("name", ""),
            "address": venue["address"] or feed_venue.get("address", ""),
            "city": venue["city"] or feed_venue.get("city", ""),
            "lat": None, "lng": None,
        }
        geo = ve.text("GEO")
        if re.fullmatch(r"\s*-?\d+(\.\d+)?\s*[;,]\s*-?\d+(\.\d+)?\s*", geo):
            lat, lng = re.split(r"[;,]", geo)
            venue["lat"], venue["lng"] = float(lat), float(lng)
        elif not location and "lat" in feed_venue:
            venue["lat"], venue["lng"] = feed_venue["lat"], feed_venue.get("lng")

        if all_day and end:
            end -= timedelta(minutes=1)        # DTEND is exclusive; the page wants the last day
        category = feed.get("category")
        if not category and categories:
            category = classify(title, categories, f"{description} {ve.text('CATEGORIES')}")

        out.append({
            "title": title,
            "start": start.isoformat(),
            "end": end.isoformat() if end else None,
            "allDay": all_day,
            "venue": venue,
            "url": ve.text("URL") or feed.get("link", ""),
            "description": description,
            "category": category,
            "price": "",
            "sourceCreated": stamp(ve.get("CREATED")),
            "sourceModified": stamp(ve.get("LAST-MODIFIED")),
        })

    def stamp(p: Prop | None) -> str | None:
        try:
            return _utc(parse_dt(p.value, p.params, tz)[0]).isoformat() if p else None
        except ValueError:
            return None

    def duration_of(ve: VEvent, start: datetime, all_day: bool) -> timedelta | None:
        if (p := ve.get("DTEND")):
            return parse_dt(p.value, p.params, tz)[0] - start
        if (p := ve.get("DURATION")):
            return parse_duration(p.value)
        return timedelta(days=1) if all_day else None

    for ve in masters:
        p = ve.get("DTSTART")
        if not p:
            continue
        start, all_day = parse_dt(p.value, p.params, tz)
        duration = duration_of(ve, start, all_day)
        uid = ve.text("UID")
        rrule = ve.get("RRULE")
        if not rrule:
            emit(ve, start, all_day, duration)
            continue

        reach_back = window_start - (duration if duration and duration > timedelta(0) else timedelta(0))
        starts = expand(start, rrule.value, tz, reach_back, window_end)
        starts += [d for d in (instants(ve.all("RDATE"), tz)) if _utc(reach_back) <= d <= _utc(window_end)]
        excluded = instants(ve.all("EXDATE"), tz)
        seen = set()
        for occ in sorted(starts, key=_utc):
            key = _utc(occ)
            if key in excluded or key in seen:
                continue
            seen.add(key)
            override = overrides.pop((uid, key), None)
            if override is not None:
                # Feeds often send only what changed; inherit the rest from the series.
                inherited = {k: v for k, v in ve.props.items() if k not in ("RRULE", "RDATE", "EXDATE", "DTEND", "DURATION")}
                override = VEvent({**inherited, **override.props})
                op = override.get("DTSTART")
                o_start, o_all_day = parse_dt(op.value, op.params, tz) if op else (occ, all_day)
                emit(override, o_start, o_all_day, duration_of(override, o_start, o_all_day))
            else:
                emit(ve, occ, all_day, duration)

    # Overrides whose master didn't produce that occurrence (e.g. moved into the window)
    for ve in overrides.values():
        p = ve.get("DTSTART")
        if p:
            start, all_day = parse_dt(p.value, p.params, tz)
            emit(ve, start, all_day, duration_of(ve, start, all_day))

    return out


class ICalScraper(Scraper):
    def fetch(self) -> list[dict]:
        url = self.source.get("url", "").strip()
        if not url:
            raise ValueError("ical source needs a \"url\"")
        if url.lower().startswith("webcal://"):
            url = "https://" + url[len("webcal://"):]
        text = self.get(url, max_age_hours=self.source.get("cacheHours", 6))
        if "BEGIN:VCALENDAR" not in text[:2000].upper():
            raise ValueError(f"{url} did not return an iCalendar feed")

        home_tz = get_tz(self.config["home"].get("timezone", "America/Los_Angeles")) or timezone.utc
        now = datetime.now(timezone.utc)
        return events_from_ics(
            text,
            window_start=now - timedelta(days=1),
            window_end=now + timedelta(days=round(30.44 * self.config["horizonMonths"])),
            default_tz=home_tz,
            feed=self.source,
            categories=self.config["categories"],
        )
