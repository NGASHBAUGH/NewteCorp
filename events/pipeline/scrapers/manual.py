"""Reads hand-entered events from data/manual.json."""
from __future__ import annotations

import json

from .base import Scraper


class ManualScraper(Scraper):
    def fetch(self) -> list[dict]:
        path = self.data_dir / "manual.json"
        with path.open(encoding="utf-8") as f:
            return json.load(f).get("events", [])
