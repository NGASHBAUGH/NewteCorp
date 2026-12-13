"""Tests for the iCal scraper and time zone fallback.

Run from events/:  python -m unittest discover pipeline/tests -t .
"""
import json
import unittest
from datetime import datetime, timezone
from pathlib import Path

from pipeline.scrapers.ical import events_from_ics, parse_duration, split_location
from pipeline.tz import USZone, get_tz

CONFIG = json.loads((Path(__file__).resolve().parents[2] / "config.json").read_text(encoding="utf-8"))
LA = get_tz("America/Los_Angeles")
WINDOW = dict(
    window_start=datetime(2027, 1, 1, tzinfo=timezone.utc),
    window_end=datetime(2027, 12, 31, tzinfo=timezone.utc),
    default_tz=LA,
)

FEED = "\r\n".join([
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "X-WR-CALNAME:Test feed",
    "BEGIN:VTIMEZONE",
    "TZID:America/Los_Angeles",
    "BEGIN:STANDARD",
    "DTSTART:19701101T020000",
    "TZOFFSETFROM:-0700",
    "TZOFFSETTO:-0800",
    "END:STANDARD",
    "END:VTIMEZONE",
    # 1. single event: folded summary, escapes, GEO, HTML description, full address
    "BEGIN:VEVENT",
    "UID:single-1",
    "DTSTART;TZID=America/Los_Angeles:20270115T193000",
    "DTEND;TZID=America/Los_Angeles:20270115T220000",
    "SUMMARY:Zouk Social\\, Beginner",
    "  Lesson",
    "LOCATION:Sample Studio\\, 100 Main St\\, Sacramento\\, CA 95814\\, USA",
    "GEO:38.58;-121.49",
    "DESCRIPTION:<p>Line one</p>\\nLine two",
    "URL:https://example.com/zouk",
    "CREATED:20261101T170000Z",
    "LAST-MODIFIED:20261205T180000Z",
    "END:VEVENT",
    # 2. weekly with COUNT, EXDATE, and a moved occurrence; crosses DST (Mar 14 2027)
    "BEGIN:VEVENT",
    "UID:trivia-1",
    "DTSTART;TZID=America/Los_Angeles:20270302T190000",
    "DTEND;TZID=America/Los_Angeles:20270302T210000",
    "RRULE:FREQ=WEEKLY;BYDAY=TU;COUNT=4",
    "EXDATE;TZID=America/Los_Angeles:20270316T190000",
    "SUMMARY:Tuesday Trivia",
    "LOCATION:Sample Brewpub\\, Grass Valley\\, CA",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:trivia-1",
    "RECURRENCE-ID;TZID=America/Los_Angeles:20270309T190000",
    "DTSTART;TZID=America/Los_Angeles:20270309T200000",
    "DTEND;TZID=America/Los_Angeles:20270309T220000",
    "SUMMARY:Tuesday Trivia (late start)",
    "END:VEVENT",
    # 3. monthly, 2nd Saturday, with UNTIL
    "BEGIN:VEVENT",
    "UID:line-1",
    "DTSTART;TZID=America/Los_Angeles:20270109T200000",
    "RRULE:FREQ=MONTHLY;BYDAY=2SA;UNTIL=20270430T000000Z",
    "SUMMARY:Line Dance Night",
    "LOCATION:Auburn CA 95603",
    "END:VEVENT",
    # 4. all-day, multi-day
    "BEGIN:VEVENT",
    "UID:fest-1",
    "DTSTART;VALUE=DATE:20270703",
    "DTEND;VALUE=DATE:20270706",
    "SUMMARY:Summer Music Festival",
    "END:VEVENT",
    # 5. UTC time with DURATION
    "BEGIN:VEVENT",
    "UID:utc-1",
    "DTSTART:20270601T030000Z",
    "DURATION:PT2H",
    "SUMMARY:Concert in the Park",
    "END:VEVENT",
    # 6. cancelled, 7. private, 8. before the window: all skipped
    "BEGIN:VEVENT",
    "UID:cancel-1",
    "DTSTART;TZID=America/Los_Angeles:20270201T190000",
    "STATUS:CANCELLED",
    "SUMMARY:Cancelled Zouk",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:private-1",
    "DTSTART;TZID=America/Los_Angeles:20270202T190000",
    "CLASS:PRIVATE",
    "SUMMARY:Dentist",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:old-1",
    "DTSTART;TZID=America/Los_Angeles:20261201T190000",
    "SUMMARY:Old Trivia",
    "END:VEVENT",
    # 9. weekly since 2020 with a nested alarm, Windows zone name
    "BEGIN:VEVENT",
    "UID:bachata-1",
    "DTSTART;TZID=Pacific Standard Time:20200106T180000",
    "RRULE:FREQ=WEEKLY;BYDAY=MO",
    "SUMMARY:Monday Bachata",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:Reminder",
    "TRIGGER:-PT30M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
])


def run(feed=None):
    return events_from_ics(FEED, feed=feed, categories=CONFIG["categories"], **WINDOW)


def by_title(events, title):
    return [e for e in events if e["title"] == title]


class TestICal(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.events = run()

    def test_single_event(self):
        (e,) = by_title(self.events, "Zouk Social, Beginner Lesson")
        self.assertEqual(e["start"], "2027-01-15T19:30:00-08:00")
        self.assertEqual(e["end"], "2027-01-15T22:00:00-08:00")
        self.assertEqual(e["venue"], {"name": "Sample Studio", "address": "100 Main St, Sacramento, CA 95814",
                                      "city": "Sacramento, CA", "lat": 38.58, "lng": -121.49})
        self.assertEqual(e["sourceCreated"], "2026-11-01T17:00:00+00:00")
        self.assertEqual(e["sourceModified"], "2026-12-05T18:00:00+00:00")
        self.assertEqual(e["description"], "Line one Line two")
        self.assertEqual(e["url"], "https://example.com/zouk")
        self.assertEqual(e["category"], "zouk")
        self.assertFalse(e["allDay"])

    def test_weekly_count_exdate_override_dst(self):
        trivia = sorted((e for e in self.events if e["title"].startswith("Tuesday Trivia")), key=lambda e: e["start"])
        self.assertEqual([(e["start"], e["title"]) for e in trivia], [
            ("2027-03-02T19:00:00-08:00", "Tuesday Trivia"),
            ("2027-03-09T20:00:00-08:00", "Tuesday Trivia (late start)"),
            ("2027-03-23T19:00:00-07:00", "Tuesday Trivia"),          # after DST starts
        ])
        self.assertEqual(trivia[0]["end"], "2027-03-02T21:00:00-08:00")
        self.assertEqual(trivia[0]["category"], "trivia")
        self.assertEqual(trivia[0]["venue"]["city"], "Grass Valley, CA")
        self.assertEqual(trivia[1]["venue"]["name"], "Sample Brewpub")    # moved one inherits LOCATION

    def test_monthly_nth_weekday_until(self):
        starts = [e["start"][:10] for e in by_title(self.events, "Line Dance Night")]
        self.assertEqual(starts, ["2027-01-09", "2027-02-13", "2027-03-13", "2027-04-10"])
        self.assertEqual(by_title(self.events, "Line Dance Night")[0]["venue"]["city"], "Auburn, CA")
        self.assertEqual(by_title(self.events, "Line Dance Night")[0]["category"], "line-dancing")

    def test_all_day(self):
        (e,) = by_title(self.events, "Summer Music Festival")
        self.assertTrue(e["allDay"])
        self.assertEqual(e["start"], "2027-07-03T00:00:00-07:00")
        self.assertEqual(e["end"], "2027-07-05T23:59:00-07:00")
        self.assertEqual(e["category"], "festival")

    def test_utc_duration(self):
        (e,) = by_title(self.events, "Concert in the Park")
        self.assertEqual(e["start"], "2027-06-01T03:00:00+00:00")
        self.assertEqual(e["end"], "2027-06-01T05:00:00+00:00")
        self.assertEqual(e["category"], "concert")

    def test_skipped(self):
        titles = {e["title"] for e in self.events}
        for t in ("Cancelled Zouk", "Dentist", "Old Trivia"):
            self.assertNotIn(t, titles)

    def test_long_running_weekly_and_alarm(self):
        bachata = by_title(self.events, "Monday Bachata")
        self.assertEqual(len(bachata), 52)                     # every Monday of 2027
        self.assertEqual(bachata[0]["start"], "2027-01-04T18:00:00-08:00")
        self.assertEqual(bachata[-1]["start"], "2027-12-27T18:00:00-08:00")
        self.assertEqual(bachata[0]["description"], "")        # VALARM text not leaked
        self.assertEqual(bachata[0]["category"], "dance")

    def test_include_exclude_and_feed_defaults(self):
        events = run({"include": ["zouk"]})
        self.assertEqual({e["title"] for e in events}, {"Zouk Social, Beginner Lesson"})
        events = run({"exclude": ["trivia"], "category": "other",
                      "venue": {"name": "Fair", "city": "Grass Valley, CA", "lat": 39.2, "lng": -121.07}})
        self.assertFalse(any("Trivia" in e["title"] for e in events))
        self.assertTrue(all(e["category"] == "other" for e in events))
        (fest,) = by_title(events, "Summer Music Festival")   # had no LOCATION -> feed venue
        self.assertEqual(fest["venue"], {"name": "Fair", "address": "", "city": "Grass Valley, CA", "lat": 39.2, "lng": -121.07})
        self.assertIsNone(fest["sourceCreated"])


class TestHelpers(unittest.TestCase):
    def test_split_location(self):
        cases = {
            "Sample Studio, 100 Main St, Sacramento, CA 95814, USA":
                ("Sample Studio", "100 Main St, Sacramento, CA 95814", "Sacramento, CA"),
            "100 Main St, Nevada City, CA 95959": ("", "100 Main St, Nevada City, CA 95959", "Nevada City, CA"),
            "Grass Valley, CA": ("", "Grass Valley, CA", "Grass Valley, CA"),
            "The Venue, Reno, NV": ("The Venue", "Reno, NV", "Reno, NV"),
            "Auburn CA 95603": ("", "Auburn CA 95603", "Auburn, CA"),
            "Somewhere Hall": ("Somewhere Hall", "", ""),
        }
        for loc, (name, address, city) in cases.items():
            self.assertEqual(split_location(loc), {"name": name, "address": address, "city": city}, loc)

    def test_duration(self):
        self.assertEqual(parse_duration("PT1H30M").total_seconds(), 5400)
        self.assertEqual(parse_duration("P1D").days, 1)
        self.assertEqual(parse_duration("P1W").days, 7)
        self.assertIsNone(parse_duration("nonsense"))

    def test_us_dst_fallback(self):
        z = USZone(-8, True, "America/Los_Angeles")
        off = lambda *a: datetime(*a, tzinfo=z).utcoffset().total_seconds() / 3600
        self.assertEqual(off(2027, 3, 14, 1, 59), -8)     # just before spring forward
        self.assertEqual(off(2027, 3, 14, 3, 0), -7)
        self.assertEqual(off(2027, 11, 7, 0, 59), -7)
        self.assertEqual(off(2027, 11, 7, 2, 0), -8)      # after fall back
        self.assertEqual(off(2027, 7, 1, 12), -7)
        self.assertEqual(off(2027, 1, 1, 12), -8)

    def test_zone_aliases(self):
        self.assertIsNotNone(get_tz("Pacific Standard Time"))
        self.assertIsNotNone(get_tz("/mozilla.org/20050126_1/America/Los_Angeles"))
        self.assertIsNone(get_tz("Mars/Olympus_Mons"))


if __name__ == "__main__":
    unittest.main()
