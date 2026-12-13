"""Time zone lookup that works with or without the `tzdata` package.

Windows Pythons often ship without the IANA database, so ZoneInfo("America/Los_Angeles")
fails there. If ZoneInfo can't find a zone, the major US zones fall back to a
built-in tzinfo that follows the current US daylight-saving rules: second Sunday
in March to first Sunday in November, at 2:00 local time. Those rules have been
in effect since 2007, so they are exact for upcoming events.

For anything outside the US, `pip install tzdata`.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone, tzinfo
from functools import lru_cache

try:
    from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
except ImportError:  # pragma: no cover
    ZoneInfo = None
    ZoneInfoNotFoundError = Exception

ZERO = timedelta(0)
HOUR = timedelta(hours=1)

# Calendar feeds from Outlook/Exchange use Windows zone names.
ALIASES = {
    "pacific standard time": "America/Los_Angeles",
    "mountain standard time": "America/Denver",
    "us mountain standard time": "America/Phoenix",
    "central standard time": "America/Chicago",
    "eastern standard time": "America/New_York",
    "us/pacific": "America/Los_Angeles",
    "pst8pdt": "America/Los_Angeles",
    "us/mountain": "America/Denver",
    "us/central": "America/Chicago",
    "us/eastern": "America/New_York",
    "utc": "UTC", "etc/utc": "UTC", "gmt": "UTC", "z": "UTC",
}

# name -> (standard UTC offset in hours, observes DST)
US_FALLBACK = {
    "America/Los_Angeles": (-8, True),
    "America/Vancouver": (-8, True),
    "America/Denver": (-7, True),
    "America/Boise": (-7, True),
    "America/Phoenix": (-7, False),
    "America/Chicago": (-6, True),
    "America/New_York": (-5, True),
}


class USZone(tzinfo):
    """Fixed standard offset plus current US DST rules."""

    def __init__(self, std_hours: int, dst: bool, name: str):
        self._std = timedelta(hours=std_hours)
        self._observes = dst
        self._name = name

    def __repr__(self) -> str:
        return f"USZone({self._name!r})"

    @staticmethod
    def _bounds(year: int) -> tuple[datetime, datetime]:
        mar8 = date(year, 3, 8)
        start = datetime(year, 3, 8 + (6 - mar8.weekday()) % 7, 2)      # 2nd Sunday of March, 2:00
        nov1 = date(year, 11, 1)
        end = datetime(year, 11, 1 + (6 - nov1.weekday()) % 7, 2)       # 1st Sunday of November, 2:00 DST
        return start, end

    def dst(self, dt: datetime | None) -> timedelta:
        if dt is None or not self._observes:
            return ZERO
        start, end = self._bounds(dt.year)
        naive = dt.replace(tzinfo=None)
        if start <= naive < end - HOUR:
            return HOUR
        if end - HOUR <= naive < end:          # 1:00-2:00 happens twice; fold picks which one
            return ZERO if getattr(dt, "fold", 0) else HOUR
        return ZERO

    def utcoffset(self, dt: datetime | None) -> timedelta:
        return self._std + self.dst(dt)

    def tzname(self, dt: datetime | None) -> str:
        return self._name


@lru_cache(maxsize=None)
def get_tz(name: str | None) -> tzinfo | None:
    """Resolve an IANA, Windows or alias zone name. Returns None if it's unknown."""
    if not name:
        return None
    name = name.strip().strip('"')
    if name.startswith("/"):                   # e.g. /mozilla.org/20050126_1/America/Los_Angeles
        name = "/".join(name.rstrip("/").split("/")[-2:])
    name = ALIASES.get(name.lower(), name)
    if name == "UTC":
        return timezone.utc
    if ZoneInfo is not None:
        try:
            return ZoneInfo(name)
        except (ZoneInfoNotFoundError, ValueError, OSError):
            pass
    if name in US_FALLBACK:
        hours, dst = US_FALLBACK[name]
        return USZone(hours, dst, name)
    return None
