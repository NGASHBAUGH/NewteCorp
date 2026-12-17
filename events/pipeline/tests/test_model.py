"""Tests for classification and duplicate merging. Run: python -m unittest discover pipeline/tests -t ."""
import json
import unittest
from pathlib import Path

from pipeline.model import classify, merge_same_slot, same_event_title

CATS = json.loads((Path(__file__).resolve().parents[2] / "config.json").read_text(encoding="utf-8"))["categories"]


class TestClassify(unittest.TestCase):
    def test_title_beats_description(self):
        self.assertEqual(classify("Sunset Snowshoe Tour", CATS, "live music on the deck after"), "other")

    def test_examples(self):
        cases = {
            "Brazilian Zouk Social": "zouk",
            "Saturday Line Dancing with Nicole": "line-dancing",
            "English Country Dance at the Grange": "dance",
            "3rd Saturdays Contra Dance": "dance",
            "Spring Street Swing Out": "dance",
            "Trivia Night at Thirsty Barrel Brewing": "trivia",
            "The Legendary Count Basie Orchestra": "concert",
            "Karaoke - Grass Valley Brewing Co.": "other",
            "Victorian Christmas Street Faire": "festival",
        }
        for title, cat in cases.items():
            self.assertEqual(classify(title, CATS), cat, title)


def ev(title, venue, start="2027-01-01T20:00:00-08:00", **kw):
    return {"title": title, "start": start, "venue": {"name": venue}, "category": kw.get("category", "other"),
            "url": kw.get("url", ""), "description": "", "price": "", "sources": [kw.get("src", "a")]}


class TestMerge(unittest.TestCase):
    def test_titles(self):
        self.assertTrue(same_event_title("The Legendary Count Basie Orchestra - Grass Valley",
                                         "The Legendary Count Basie Orchestra at The Center for the Arts"))
        self.assertTrue(same_event_title("143rd Donation Day Parade", "Donation Day Parade"))
        self.assertTrue(same_event_title("3rd SATURDAYS CONTRA DANCE WITH LIVE BAND in GRASS VALLEY",
                                         "3rd Saturdays Contra Dance, Grass Valley CA"))
        self.assertFalse(same_event_title("Full Moon Snowshoe Tour with Warm Drinks",
                                          "Sunset Snowshoe Tour with Warm Drinks"))

    def test_merge(self):
        events = [
            ev("Count Basie Orchestra - Grass Valley", "The Center for the Arts", src="a"),
            ev("Count Basie Orchestra at The Center", "Center for the Arts", src="b", url="https://x", category="concert"),
            ev("Count Basie Orchestra", "Center for the Arts", start="2027-01-02T20:00:00-08:00"),   # other day
            ev("Full Moon Snowshoe Tour", "Truckee"), ev("Sunset Snowshoe Tour", "Truckee"),       # different events
            ev("No venue A", ""), ev("No venue A", ""),                                             # never merged
        ]
        out = merge_same_slot(events)
        self.assertEqual(len(out), 6)
        self.assertEqual(out[0]["url"], "https://x")
        self.assertEqual(out[0]["category"], "concert")
        self.assertEqual(out[0]["sources"], ["a", "b"])
        self.assertEqual(out[0]["alsoListedAs"], ["Count Basie Orchestra at The Center"])

    def test_all_day_folds_into_timed(self):
        all_day = ev("Jackie Greene", "The Center for the Arts", start="2027-02-13T00:00:00-08:00", src="movita")
        all_day["allDay"] = True
        timed = ev("Jackie Greene at The Center for the Arts", "Center for the Arts",
                   start="2027-02-13T20:00:00-08:00", src="county", category="concert")
        out = merge_same_slot([all_day, timed])          # all-day sorts first by time, timed still wins
        self.assertEqual(len(out), 1)
        self.assertEqual(out[0]["start"], "2027-02-13T20:00:00-08:00")
        self.assertEqual(out[0]["sources"], ["county", "movita"])
        # two timed listings at different times the same day stay separate
        a = ev("Open Mic", "Seven Stars", start="2027-02-13T18:00:00-08:00")
        b = ev("Open Mic", "Seven Stars", start="2027-02-13T21:00:00-08:00")
        self.assertEqual(len(merge_same_slot([a, b])), 2)


if __name__ == "__main__":
    unittest.main()
