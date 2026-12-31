import importlib.util
import unittest
from pathlib import Path
from unittest.mock import patch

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

    def test_pdf_uses_asset_limit_only_for_pdf_responses(self):
        with patch.object(app, 'build_opener') as opener, patch.object(app.subprocess, 'run') as parse:
            response = opener.return_value.open.return_value.__enter__.return_value
            response.geturl.return_value = self.url
            response.headers.get_content_type.return_value = 'application/pdf'
            response.read.return_value = b'x' * (app.MAX_HTML + 1)
            parse.return_value.returncode = 0
            parse.return_value.stdout = b'Annual ticket prices'
            self.assertEqual(app.fetch(self.url, {'furdo.example'})['lines'], ['Annual ticket prices'])
            response.read.assert_called_with(app.MAX_ASSET + 1)
            response.headers.get_content_type.return_value = 'text/html'
            self.assertIn('méretkorlát', app.fetch(self.url, {'furdo.example'})['error'])
            response.read.assert_called_with(app.MAX_HTML + 1)
            response.headers.get_content_type.return_value = 'application/pdf'
            response.read.return_value = b'x' * (app.MAX_ASSET + 1)
            self.assertIn('méretkorlát', app.fetch(self.url, {'furdo.example'})['error'])
            parse.assert_called_once()

    def test_markup_preserves_tariff_rows_and_ignores_scripts(self):
        page = app.SourceHTML()
        page.feed('<script>Felnőtt 4 000 Ft</script><table><tr><td>Felnőtt</td><td>5 200 Ft</td></tr></table>')
        self.assertEqual(page.lines(), ['Felnőtt | 5 200 Ft'])

    def test_tooltip_dates_stay_separate_from_tariff_cells(self):
        page = app.SourceHTML()
        page.feed('<table><tr><th>Hétköznap</th><th>Kiemelt időszak'
                  '<sup data-bs-toggle="tooltip" data-bs-title="december 18. – január 6."></sup>'
                  '</th></tr><tr><td>5 000 Ft</td><td>6 000 Ft</td></tr></table>')
        self.assertEqual(page.lines(), ['Hétköznap | Kiemelt időszak', '5 000 Ft | 6 000 Ft',
                                        'december 18. – január 6.'])

    def test_future_period_keeps_its_own_date_amount_and_failed_readback(self):
        tariff = self.url + '-unnepi'
        hours = 'https://furdo.example/nyitva'
        seasonal = {**self.rule, 'url': tariff, 'validFrom': '2026-12-18', 'validThrough': '2027-01-06',
                    'supportUrl': hours, 'supportChecks': ['A teljes időszakban hétvégi ár.'],
                    'dayTicketTemplate': 'Felnőtt egész napos {ár} Ft.'}
        config = {'price': {**self.rule, 'periods': [seasonal]}}
        def page(url, lines):
            return {'url': url, 'lines': lines, 'links': [], 'error': None}
        pages = {self.url: page(self.url, self.rule['checks']),
                 tariff: page(tariff, ['Felnőtt egész napos | 6 400 Ft']),
                 hours: page(hours, seasonal['supportChecks'])}
        with patch.object(app, 'fetch', side_effect=lambda url, _: pages[url]) as fetch:
            sources = app.collect({'website': self.url}, config, self.today)
        self.assertEqual(set(sources), set(pages))
        self.assertEqual(fetch.call_count, 3)
        first = app.result('price', {}, config, sources, {}, self.now, self.today)
        self.assertEqual(first['amountHuf'], 5200)
        [future] = first['periods']
        self.assertEqual((future['status'], future['amountHuf'], future['verifiedAt'],
                          future['validFrom'], future['dayTicketTemplate'], future['supportUrl']),
                         ('verified', 6400, self.now, '2026-12-18', seasonal['dayTicketTemplate'], hours))
        pages[hours]['error'] = 'HTTP 503'
        checked = '2026-12-22T08:00:00Z'
        failed = app.result('price', {}, config, pages, first, checked, '2026-12-22')
        [historical] = failed['periods']
        self.assertEqual((historical['status'], historical['verifiedAt'], historical['amountHuf'],
                          historical['attemptedAt']), ('uncertain', self.now, 6400, checked))
        self.assertEqual(failed['verifiedAt'], checked)
        failed_without_history = app.result('price', {}, config, pages, {}, checked, '2026-12-22')
        self.assertIsNone(failed_without_history['periods'][0]['value'])

    def test_holiday_hours_end_without_overwriting_ordinary_hours(self):
        special = {'url': self.url, 'checks':['Ünnepi 10–16'], 'value':'10–16',
                   'validFrom':'2026-12-18', 'validThrough':'2027-01-06'}
        rule = {'url':self.url, 'checks':['Uszoda 7–19'], 'value':'7–19', 'periods':[special]}
        pages = {self.url:{'url':self.url, 'lines':['Uszoda 7–19','Ünnepi 10–16'], 'error':None}}
        first = app.result('hours', {}, {'hours':rule}, pages, {}, self.now, self.today)
        self.assertEqual((first['value'], first['periods'][0]['value']), ('7–19', '10–16'))
        jan7 = app.result('hours', {}, {'hours':rule}, pages, first, '2027-01-07T08:00:00Z', '2027-01-07')
        self.assertNotIn('periods', jan7)
        self.assertEqual((jan7['status'], jan7['value']), ('verified', '7–19'))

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

    def test_aquarius_poster_requires_unique_link_and_exact_file_despite_timestamp(self):
        url = 'https://www.aquariusspa.hu/image/posts/unnep.jpg?w=1280&v08'
        linked = url + '?v1798097817'
        rule = dict(self.rule, assetUrl=url, assetSha256='a' * 64)
        page = dict(lines=self.rule['checks'], references=[linked], assetDigests={linked: 'a' * 64})
        self.assertEqual(app.referenced_asset(rule, page), linked)
        self.assertIsNotNone(app.confirmed(rule, page, self.today))
        for other in ([linked.replace('1280', '640')], [linked, url + '?v1798097818'], []):
            self.assertIsNone(app.referenced_asset(rule, dict(page, references=other)))
        page['assetDigests'][linked] = 'b' * 64
        self.assertIsNone(app.confirmed(rule, page, self.today))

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
