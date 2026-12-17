"""Base class every scraper implements."""
from __future__ import annotations

import urllib.request
import urllib.robotparser
from abc import ABC, abstractmethod
from pathlib import Path
from urllib.parse import urlparse
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from ..store import Store

USER_AGENT = "personal-events-pipeline/0.1"
_robots: dict[str, urllib.robotparser.RobotFileParser | None] = {}


def robots_allowed(url: str) -> bool:
    """Honor the site's robots.txt for our user agent. If robots.txt can't be read
    (missing, 404, timeout), crawling is allowed, as is conventional."""
    parts = urlparse(url)
    if parts.scheme not in ("http", "https"):
        return True
    base = f"{parts.scheme}://{parts.netloc}"
    if base not in _robots:
        rp = urllib.robotparser.RobotFileParser()
        try:
            req = urllib.request.Request(base + "/robots.txt", headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=15) as r:
                rp.parse(r.read().decode("utf-8", errors="replace").splitlines())
            _robots[base] = rp
        except Exception:
            _robots[base] = None
    rp = _robots[base]
    return True if rp is None else rp.can_fetch(USER_AGENT, url)


class Scraper(ABC):
    """A scraper turns one sources.json entry into a list of raw event dicts.

    Raw dicts need at least `title` and `start` (ISO 8601 with offset).
    Optional: end, allDay, category, venue{name, city, lat, lng}, price, url,
    description. Anything missing is filled in by model.normalize().
    """

    def __init__(self, source: dict, data_dir: Path, store: "Store", config: dict):
        self.source = source
        self.data_dir = data_dir
        self.store = store
        self.config = config  # config.json: home, horizonMonths, categories

    @property
    def id(self) -> str:
        return self.source["id"]

    def get(self, url: str, max_age_hours: float = 12) -> str:
        """GET a URL as text. Responses are cached in the raw_pages table, so
        re-runs within max_age_hours re-parse the cached copy without hitting the site."""
        cached = self.store.get_page(url, max_age_hours)
        if cached is not None:
            return cached
        if not robots_allowed(url):
            raise PermissionError(f"{url} is disallowed by the site's robots.txt")
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=30) as resp:
            body = resp.read().decode(resp.headers.get_content_charset() or "utf-8", errors="replace")
            self.store.put_page(url, self.id, resp.status, body)
        return body

    @abstractmethod
    def fetch(self) -> list[dict]:
        ...
