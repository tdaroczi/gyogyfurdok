import importlib.util
import unittest
from pathlib import Path

path = Path(__file__).resolve().parents[1] / 'scripts/check-operations.py'
spec = importlib.util.spec_from_file_location('operations', path)
app = importlib.util.module_from_spec(spec)
spec.loader.exec_module(app)


class OperatorChecks(unittest.TestCase):
    url = 'https://furdo.example/arak'
    rule = {'url': url, 'checks': ['Felnőtt egész napos | 5 200 Ft'],
            'value': 'Felnőtt egész napos 5 200 Ft.', 'amountHuf': 5200}
    today = '2026-12-10'
    now = today + 'T09:00:00Z'

    def field(self, lines, previous=None, rule=None, error=None):
        config = {'price': rule or self.rule}
        page = {'url': self.url, 'lines': lines, 'error': error}
        return app.result('price', {}, config, {self.url: page}, previous or {}, self.now, self.today)

    def test_extract_and_match_same_official_tariff_scope(self):
        first = self.field(['FELNŐTT egész napos | 5 200 Ft'])
        self.assertEqual((first['status'], first['amountHuf']), ('verified', 5200))
        changed = self.field(['Felnőtt egész napos | 5 450 Ft'], first)
        self.assertEqual((changed['status'], changed['amountHuf']), ('changed', 5450))
        self.assertIn('5 450 Ft', changed['value'])
        ambiguous = self.field(['Felnőtt egész napos | 5 200 Ft', 'Felnőtt egész napos | 4 200 Ft'], first)
        self.assertEqual(ambiguous['status'], 'uncertain')

    def test_old_value_is_historical_even_if_homepage_was_reachable(self):
        old = {'sourceUrl': self.url, 'verifiedAt': '2026-10-01', 'value': 'Októberi adat', 'fetchedAt':'2026-10-01'}
        broken = self.field([], old, error='HTTP 503')
        self.assertEqual((broken['status'], broken['value'], broken['verifiedAt'], broken['fetchedAt']),
                         ('unavailable', 'Októberi adat', '2026-10-01', '2026-10-01'))
        different_scope = self.field(['Szauna egész napos | 5 200 Ft'], old)
        self.assertEqual(different_scope['status'], 'uncertain')
        self.assertEqual(different_scope['fetchedAt'], self.now)
        self.assertEqual(different_scope['verifiedAt'], '2026-10-01')
        expired = self.field(self.rule['checks'], old, {**self.rule, 'validThrough':'2026-12-09'})
        self.assertEqual(expired['status'], 'uncertain')
        self.assertIn('lejárt', expired['note'])
        self.assertIsNone(app.confirmed({**self.rule,'validFrom':'2026-12-11'},{'lines': self.rule['checks']},self.today))

    def test_unrelated_site_and_missing_sources_never_confirm(self):
        no = app.result('hours', {}, {}, {}, {}, self.now, self.today)
        self.assertEqual(no['status'], 'missing_source')
        pages = {'https://furdo.example/': {'url':'https://furdo.example/','lines':['Kemping felnőtt 5 200 Ft'],'error':None}}
        missing = app.result('price', {}, {'price': self.rule}, pages, {}, self.now, self.today)
        self.assertEqual(missing['status'], 'unavailable')
        self.assertEqual(app.link_score('https://furdo.example/kemping/arak','Árak','price'), 0)

    def test_markup_preserves_tariff_rows_and_ignores_scripts(self):
        page = app.SourceHTML()
        page.feed('<script>Felnőtt 4 000 Ft</script><table><tr><td>Felnőtt</td><td>5 200 Ft</td></tr></table>')
        self.assertEqual(page.lines(), ['Felnőtt | 5 200 Ft'])

    def test_asset_must_still_be_linked_and_have_the_reviewed_content(self):
        image = 'https://furdo.example/tarifa.jpg'
        digest = 'a' * 64
        rule = {**self.rule, 'checks': ['Árjegyzék'], 'assetUrl': image, 'assetSha256': digest}
        page = {'url': self.url, 'lines': ['Árjegyzék'], 'error': None, 'references': [image], 'assetDigests': {image: digest}}
        def verify(field):
            return app.result(field, {}, {field: rule}, {self.url: page}, {}, self.now, self.today)
        for field in ('price', 'hours'):
            self.assertEqual(verify(field)['status'], 'verified')
        page['assetDigests'][image] = 'b' * 64
        self.assertEqual(verify('price')['status'], 'uncertain')
        self.assertTrue(verify('price')['changeDetected'])
        page['assetDigests'][image] = digest
        page['references'] = []
        self.assertEqual(verify('price')['status'], 'uncertain')
        parser = app.SourceHTML()
        parser.feed('<img src="p1.jpg" srcset="p2.jpg 2x, p3.jpg 3x"><iframe src="/viewer.php?file=https%3A%2F%2Ffurdo.example%2Flap.pdf"></iframe>')
        self.assertTrue({'p1.jpg', 'p2.jpg', 'p3.jpg', 'https://furdo.example/lap.pdf'} <= parser.references)

    def test_an_old_pdf_requires_a_current_publisher_reference(self):
        index = 'https://furdo.example/tarifak'
        doc = {**self.rule, 'linkedFrom': index}
        page = {'url': self.url, 'lines': self.rule['checks'], 'error': None}
        parent = {'url': index, 'references': ['https://furdo.example/replacement'], 'error': None}
        pages = {self.url: page, index: parent}
        def status():
            return app.result('price', {}, {'price': doc}, pages, {}, self.now, self.today)['status']
        self.assertEqual(status(), 'uncertain')
        parent['references'].append(self.url)
        self.assertEqual(status(), 'verified')
        parent['error'] = 'HTTP 503'
        self.assertEqual(status(), 'uncertain')


if __name__ == '__main__':
    unittest.main()
