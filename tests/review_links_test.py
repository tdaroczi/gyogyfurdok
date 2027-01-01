import runpy
import unittest
from pathlib import Path

venue_key = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'scripts/check-review-links.py'))['venue_key']


class VenueLinks(unittest.TestCase):
    def test_only_the_reviewed_pension_is_a_valid_lodging_path_on_szallas(self):
        url = 'https://szallas.hu/barathegyi-panzio-pecsvarad'
        self.assertIsNotNone(venue_key(url))
        self.assertEqual(venue_key(url), venue_key(url + '/?lang=hu'))
        self.assertIsNone(venue_key(url + '-masik'))
        self.assertIsNone(venue_key(url.replace('szallas.hu', 'example.com')))

    def test_hospital_and_park_baths_in_the_same_town_are_distinct(self):
        base = 'https://szallas.hu/programok/'
        hospital = venue_key(base + 'rona-kincse-gyogyfurdo-kiskunfelegyhaza-p7022')
        park = venue_key(base + 'felegyhazi-termal-parkfurdo-kiskunfelegyhaza-p4486')
        self.assertIsNotNone(hospital)
        self.assertIsNotNone(park)
        self.assertNotEqual(hospital, park)
