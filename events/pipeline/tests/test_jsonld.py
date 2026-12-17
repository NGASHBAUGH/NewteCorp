"""Tests for the JSON-LD scraper. Run: python -m unittest discover pipeline/tests -t ."""
import json
import unittest
from pathlib import Path

from pipeline.scrapers.jsonld import events_in_html, parse_events
from pipeline.tz import get_tz

CATS = json.loads((Path(__file__).resolve().parents[2] / "config.json").read_text(encoding="utf-8"))["categories"]
LA = get_tz("America/Los_Angeles")

PAGE = """<html><head>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Site"}</script>
<script type="application/ld+json">
{"@context":"https://schema.org","@type":"ItemList","itemListElement":[
  {"@type":"ListItem","position":1,"item":{"@type":"Event","name":"Hunxho","startDate":"2026-12-20",
    "location":{"@type":"Place","name":"Ace of Spades","address":{"@type":"PostalAddress","addressLocality":"Sacramento","addressRegion":"CA"}},
    "performer":[{"@type":"MusicGroup","name":"Hunxho"}],"url":"/event/hunxho"}},
  {"@type":"DanceEvent","name":"Brazilian Zouk Social","startDate":"2027-01-09T20:00:00-08:00","endDate":"2027-01-09T23:30:00-08:00",
    "location":{"@type":"Place","name":"Studio","address":{"@type":"PostalAddress","streetAddress":"1 Main St","addressLocality":"Reno","addressRegion":"NV","postalCode":"89501"},
      "geo":{"@type":"GeoCoordinates","latitude":"39.52","longitude":"-119.81"}},
    "offers":[{"@type":"Offer","price":"15"},{"@type":"Offer","price":"20"}]},
  {"@type":"Event","name":"Cancelled Show","startDate":"2027-01-10","eventStatus":"https://schema.org/EventCancelled"},
  {"@type":"Event","name":"Christmas Show | Official Ticket + Hotel Pack","startDate":"2026-12-19"},
  {"@type":"Event","name":"Free Trivia","startDate":"2027-01-11T19:00:00","offers":{"price":"0"},"location":"Thirsty Barrel, Grass Valley"}
]}
</script></head></html>"""


class TestJsonLd(unittest.TestCase):
    def setUp(self):
        nodes = events_in_html(PAGE)
        self.assertEqual(len(nodes), 5)
        self.events = {e["title"]: e for e in parse_events(
            nodes, base_url="https://movita.live/events/sacramento", home_tz=LA,
            feed={"exclude": ["hotel pack"]}, categories=CATS)}

    def test_skips_cancelled_and_excluded(self):
        self.assertEqual(set(self.events), {"Hunxho", "Brazilian Zouk Social", "Free Trivia"})

    def test_date_only_is_all_day_music(self):
        e = self.events["Hunxho"]
        self.assertTrue(e["allDay"])
        self.assertEqual(e["start"], "2026-12-20T00:00:00-08:00")
        self.assertEqual(e["end"], "2026-12-20T23:59:00-08:00")
        self.assertEqual(e["category"], "concert")             # MusicGroup performer
        self.assertEqual(e["url"], "https://movita.live/event/hunxho")
        self.assertEqual(e["venue"]["city"], "Sacramento, CA")

    def test_full_event(self):
        e = self.events["Brazilian Zouk Social"]
        self.assertFalse(e["allDay"])
        self.assertEqual(e["category"], "zouk")
        self.assertEqual(e["price"], "From $15")
        self.assertEqual(e["venue"], {"name": "Studio", "address": "1 Main St, Reno, NV 89501",
                                      "city": "Reno, NV", "lat": 39.52, "lng": -119.81})

    def test_naive_time_and_string_location(self):
        e = self.events["Free Trivia"]
        self.assertEqual(e["start"], "2027-01-11T19:00:00-08:00")
        self.assertEqual(e["price"], "Free")
        self.assertEqual(e["venue"]["name"], "Thirsty Barrel, Grass Valley")
        self.assertEqual(e["category"], "trivia")


if __name__ == "__main__":
    unittest.main()
