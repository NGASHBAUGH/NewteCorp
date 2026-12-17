"""Tests for the source hunt's pure helpers. Run: python -m unittest discover pipeline/tests -t ."""
import unittest

from pipeline.hunt import _skipped, domain_of, known_domains, search_queries, unique_id


class TestHunt(unittest.TestCase):
    def test_domain_and_skip(self):
        self.assertEqual(domain_of("https://www.MinersFoundry.org/events?x=1"), "minersfoundry.org")
        skip = ["facebook.com", "eventbrite.", "salesforce-sites.com"]
        self.assertTrue(_skipped("m.facebook.com", skip))
        self.assertTrue(_skipped("eventbrite.co.uk", skip))
        self.assertTrue(_skipped("thecenter.my.salesforce-sites.com", skip))
        self.assertFalse(_skipped("notfacebook.com", skip))

    def test_known_domains(self):
        sources = [{"url": "https://www.trumba.com/calendars/x.ics"}, {"urls": ["https://movita.live/events/reno"]}, {}]
        self.assertEqual(known_domains(sources), {"trumba.com", "movita.live"})

    def test_query_rotation_covers_everything(self):
        disc = {"searchQueries": ["zouk {place}", "trivia {place}", "line dancing {place}"],
                "searchPlaces": ["Reno NV", "Auburn CA"], "maxSearchQueries": 4}
        seen = set()
        for run in range(3):
            batch = search_queries(disc, run)
            self.assertEqual(len(batch), 4)
            seen |= set(batch)
        self.assertEqual(len(seen), 6)
        self.assertIn("zouk Reno NV", seen)
        self.assertEqual(search_queries({**disc, "maxSearchQueries": 0}, 0), [])

    def test_unique_id(self):
        self.assertEqual(unique_id("ical-x", [{"id": "ical-x"}, {"id": "ical-x-2"}]), "ical-x-3")


if __name__ == "__main__":
    unittest.main()
