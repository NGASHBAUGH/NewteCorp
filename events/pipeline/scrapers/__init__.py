"""Scraper registry.

To add a source:
  1. Create pipeline/scrapers/<name>.py with a class that subclasses Scraper.
  2. Register it in SCRAPERS below.
  3. Add or enable an entry in data/sources.json with "scraper": "<name>".
"""
from .base import Scraper
from .ical import ICalScraper
from .jsonld import JsonLdScraper
from .manual import ManualScraper
from .squarespace import SquarespaceScraper

SCRAPERS: dict[str, type[Scraper]] = {
    "manual": ManualScraper,
    "ical": ICalScraper,
    "squarespace": SquarespaceScraper,
    "jsonld": JsonLdScraper,
    # "eventbrite": EventbriteScraper,
    # "meetup": MeetupScraper,
    # "concerts": ConcertScraper,
    # "venues": VenueScraper,
}
