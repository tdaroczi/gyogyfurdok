#!/usr/bin/env python3
"""Check bath operators' public tariff and opening-hour pages. Standard library only."""
import argparse
import concurrent.futures
import datetime as dt
import hashlib
import json
import re
import os
import subprocess
import tempfile
import unicodedata
from html.parser import HTMLParser
from pathlib import Path
from zoneinfo import ZoneInfo
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, quote, urljoin, urlsplit, urlunsplit
from urllib.request import build_opener, HTTPRedirectHandler, Request

ROOT = Path(__file__).resolve().parents[1]
FIELDS = ('price', 'hours')
UA = 'GyogyfurdokForrasellenor/1.0 (+https://github.com/tdaroczi/gyogyfurdok)'
IGNORED = {'script', 'style', 'svg', 'noscript', 'template'}
BREAKS = {'p', 'div', 'section', 'br', 'table', 'tr', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'footer'}
TIME = re.compile(r'(?<!\d)(?:[01]?\d|2[0-4])[:.]\d{2}\s*(?:[-–—]|órától)\s*(?:[01]?\d|2[0-4])[:.]\d{2}(?!\d)', re.I)
PRICE = re.compile(r'(?<!\d)\d{1,2}[ .]?\d{3}(?:[,.]-)?\s*(?:ft\b|huf\b|forint)', re.I)
PRICE_SUBJECT = re.compile(r'felnott|napijegy|napi jegy|napi belepo|egesz napos|egesznapos|teljes aru|belepojegy', re.I)
HOURS_SUBJECT = re.compile(r'hetfo|kedd|szerda|csutortok|pentek|szombat|vasarnap|naponta|mindennap|minden nap|hetkoznap|hetvege|nyitva|furd[oő]')
BAD_LINK = re.compile(r'facebook|instagram|ajandek|voucher|szauna|etterem|ettermi|masszazs|kemping|hammam|hammám|gyogyaszati-arak|kozlemeny|parkol|allas|booking|jegyvasarlas|szallas|gyogykezel|orvosi|uszasoktatas')
MAX_HTML = 3_000_000
MAX_ASSET = 18_000_000


def fold(text):
    return ''.join(x for x in unicodedata.normalize('NFKD', text.lower()) if not unicodedata.combining(x))


def clean(text):
    return ' '.join(text.split())


def host(url):
    return (urlsplit(url).hostname or '').lower().removeprefix('www.')


def canonical(url):
    parts = urlsplit(url)
    if parts.scheme not in ('https', 'http') or not parts.hostname or parts.username or parts.password:
        return None
    path = quote(parts.path or '/', safe="/%:@!$&'()*+,;=-._~")
    query = quote(parts.query, safe="/%:@!$&'()*+,;=?-._~")
    return urlunsplit((parts.scheme, parts.netloc, path, query, ''))


class SourceHTML(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.skip = 0
        self.raw = []
        self.tooltips = []
        self.links = []
        self.references = set()
        self.anchor = None

    def handle_starttag(self, tag, attrs):
        if tag in IGNORED:
            self.skip += 1
        if self.skip:
            return
        attrs = dict(attrs)
        if attrs.get('data-bs-toggle') == 'tooltip' and attrs.get('data-bs-title'):
            self.tooltips.append(clean(attrs['data-bs-title']))
        if tag in ('a', 'img', 'source', 'iframe', 'embed', 'object'):
            for name in ('href', 'src', 'data', 'data-src', 'data-lazy-src', 'data-original'):
                if href := attrs.get(name):
                    self.references.add(href)
                    if tag == 'iframe':
                        self.references.update(parse_qs(urlsplit(href).query).get('file', []))
            for name in ('srcset', 'data-srcset', 'data-lazy-srcset'):
                for candidate in re.split(r',\s+|(?<=x),|(?<=w),', attrs.get(name) or ''):
                    if candidate.strip():
                        self.references.add(candidate.split()[0])
        if tag == 'a':
            self.anchor = [attrs.get('href') or '', []]
        if tag in BREAKS:
            self.raw.append('\n')
        if tag in ('td', 'th'):
            self.raw.append(' | ')

    def handle_endtag(self, tag):
        if self.skip:
            if tag in IGNORED:
                self.skip -= 1
            return
        if tag == 'a' and self.anchor:
            self.links.append((self.anchor[0], clean(' '.join(self.anchor[1]))))
            self.anchor = None
        if tag in BREAKS:
            self.raw.append('\n')

    def handle_data(self, data):
        if not self.skip:
            self.raw.append(data)
            if self.anchor:
                self.anchor[1].append(data)

    def lines(self):
        # Keep date footnotes readable without interrupting the tariff table's rows.
        return [s for row in ''.join(self.raw).splitlines() if (s := clean(row).strip(' |'))] + self.tooltips


class OperatorRedirect(HTTPRedirectHandler):
    def __init__(self, domains):
        self.domains = domains

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not canonical(newurl) or host(newurl) not in self.domains:
            raise ValueError('Másik domainre irányít; az üzemeltető azonosságát felül kell vizsgálni.')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch(url, domains):
    """Only operator domains that were selected for this facility may be followed."""
    entry = {'url': url, 'lines': [], 'links': [], 'references': [], 'error': None}
    try:
        req = Request(canonical(url), headers={'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,application/pdf'})
        with build_opener(OperatorRedirect(domains)).open(req, timeout=9) as resp:
            entry['url'] = resp.geturl()
            media = resp.headers.get_content_type()
            if media not in ('text/html', 'application/xhtml+xml', 'application/pdf'):
                raise ValueError('A hivatkozás nem tartalmaz feldolgozható szöveges adatlapot.')
            # Illustrated tariff PDFs can be substantially larger than HTML pages.
            limit = MAX_ASSET if media == 'application/pdf' else MAX_HTML
            data = resp.read(limit + 1)
            if len(data) > limit:
                raise ValueError('A forrás meghaladja a méretkorlátot.')
            if media == 'application/pdf':
                try:
                    parsed = subprocess.run(['pdftotext', '-f', '1', '-l', '12', '-layout', '-nopgbrk', '-', '-'], input=data,
                                            capture_output=True, timeout=10)
                except (FileNotFoundError, subprocess.TimeoutExpired):
                    raise ValueError('A PDF szövegének ellenőrzéséhez a pdftotext szükséges.')
                if parsed.returncode:
                    raise ValueError('A PDF szövege nem volt kiolvasható.')
                entry['lines'] = [clean(line) for line in parsed.stdout.decode('utf-8', 'replace').splitlines() if clean(line)]
                if not entry['lines']:
                    raise ValueError('A PDF képként tartalmazza az adatokat, kézi ellenőrzés szükséges.')
                return entry
            charset = resp.headers.get_content_charset()
            if not charset:
                meta = re.search(br'charset\s*=\s*["\']?([\w-]+)', data[:12000], re.I)
                charset = meta[1].decode() if meta else 'utf-8'
            html = data.decode(charset, errors='replace')
        parser = SourceHTML()
        parser.feed(html)
        entry['lines'] = parser.lines()
        intro = fold(' '.join(entry['lines'][:8]))[:800]
        if len(clean(' '.join(entry['lines']))) < 70 or re.search(r'checking your browser|one moment, please|just a moment|verify you are human|access denied|enable javascript and cookies to continue|web server is returning an unknown error', intro):
            raise ValueError('A forrás nem adott olvasható üzemeltetői adatlapot.')
        for href, label in parser.links:
            target = canonical(urljoin(entry['url'], href))
            if target and host(target) in domains:
                entry['links'].append((target, label))
        entry['references'] = sorted({target for href in parser.references
                                     if (target := canonical(urljoin(entry['url'], href))) and host(target) in domains})
    except HTTPError as exc:
        entry['error'] = 'HTTP ' + str(exc.code)
    except (URLError, OSError) as exc:
        reason = str(exc).lower()
        if 'certificate' in reason or 'ssl' in reason:
            entry['error'] = 'A webhely titkosított kapcsolata nem hitelesíthető.'
        elif 'timed out' in reason:
            entry['error'] = 'A webhely nem válaszolt időben.'
        else:
            entry['error'] = 'A webhelyet hálózati hiba miatt nem sikerült elérni.'
    except (ValueError, LookupError) as exc:
        entry['error'] = clean(str(exc))[:180]
    return entry


def referenced_asset(rule, page):
    asset = canonical(rule.get('assetUrl', ''))
    # Aquarius appends a per-request timestamp to its poster URLs. Fetch the
    # actual linked file and still require the full, previously reviewed hash.
    if asset and host(asset) == 'aquariusspa.hu' and urlsplit(asset).path.startswith('/image/posts/'):
        matches = [ref for ref in page.get('references', [])
                   if re.sub(r'\?v[0-9]{10}$', '', ref) == asset]
        return matches[0] if len(matches) == 1 else None
    return asset


def asset_digest(url, domains):
    url = canonical(url)
    if not url or host(url) not in domains:
        return None
    try:
        req = Request(url, headers={'User-Agent': UA})
        with build_opener(OperatorRedirect(domains)).open(req, timeout=9) as resp:
            digest = hashlib.sha256()
            size = 0
            while chunk := resp.read(64 * 1024):
                size += len(chunk)
                if size > MAX_ASSET:
                    return None
                digest.update(chunk)
            if size:
                return digest.hexdigest()
    except (OSError, ValueError, HTTPError, URLError):
        pass
    return None


def link_score(url, label, kind):
    path = fold(urlsplit(url).path)
    text = fold(label)
    if re.search(r'/(?:en|de|pl|ru|it|fr|sk|ro)(?:/|$)', path) or BAD_LINK.search(path + ' ' + text):
        return 0
    if re.search(r'\.(?:png|jpg|webp|jpeg|pdf|docx?)$', path):
        return 0
    rx = r'(^|[/ -])(?:jegyarak|furdoarak|arak|araink|arlista|belepo(?:jegy)?arak|belepojegyek|jegyek|jegyaraink|dijszabas)(?:[/ -]|$)' if kind == 'price' else r'nyitva[ -]?tartas|nyitva[ -]?tartasi|opening-hours'
    return 3 * bool(re.search(rx, path)) + 2 * bool(re.search(rx, text))


def collect(bath, cfg, today):
    primary = cfg.get('site', bath['website'])
    if not primary:
        return {}
    domains = {host(primary), *cfg.get('domains', [])}
    selected = {}
    primary_result = fetch(primary, domains)
    selected[primary] = primary_result
    anchors = primary_result['links'][:]
    anchors += [(u, '') for u in bath.get('sourceUrls', []) if host(u) in domains]
    for kind in FIELDS:
        urls = []
        if url := cfg.get(kind, {}).get('url'):
            urls.append(url)
        candidates = sorted(((link_score(u, label, kind), u) for u, label in anchors), key=lambda x: -x[0])
        urls.extend(dict.fromkeys(u for score, u in candidates if score))
        for url in dict.fromkeys(urls[:2]):
            if canonical(url) and host(url) in domains and url not in selected:
                selected[url] = fetch(url, domains)
    rules = []
    for kind in FIELDS:
        rule = cfg.get(kind, {})
        rules.append(rule)
        rules.extend(p for p in rule.get('periods', []) if p.get('validThrough', '9999-12-31') >= today)
    for rule in rules:
        for key in ('url', 'linkedFrom', 'supportUrl'):
            url = rule.get(key)
            if url and canonical(url) and host(url) in domains and url not in selected:
                selected[url] = fetch(url, domains)
        page = selected.get(rule.get('url'))
        asset = referenced_asset(rule, page or {})
        if page and asset and asset in page.get('references', []):
            digests = page.setdefault('assetDigests', {})
            if asset not in digests:
                digests[asset] = asset_digest(asset, domains)
    return selected


def timestamp():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')


def read_json(path, default):
    return json.loads(path.read_text()) if path.exists() else default


def amount_pattern(number):
    # A supported layout may group thousands with a space, dot or no separator.
    digits = str(number)
    return r'(?<![0-9])' + re.escape(digits[:-3]) + r'[ .]?' + digits[-3:] + r'(?![0-9])'


def confirmed(rule, page, today):
    if not rule.get('checks') or not rule.get('value'):
        return None
    if rule.get('validThrough', '9999-12-31') < today or rule.get('validFrom', '0001-01-01') > today:
        return None
    content = fold(clean(' '.join(page['lines'])))
    display = rule['value']
    old_amount = rule.get('amountHuf')
    if rule.get('assetUrl') or rule.get('assetSha256'):
        asset = referenced_asset(rule, page)
        digest = rule.get('assetSha256') or ''
        if (asset not in page.get('references', []) or not re.fullmatch('[a-f0-9]{64}', digest)
                or page.get('assetDigests', {}).get(asset) != digest):
            return None
        if all(fold(clean(marker)) in content for marker in rule['checks']):
            return display, old_amount
        return None
    new_amounts = set()
    for snippet in rule['checks']:
        needle = fold(clean(snippet))
        numbers = list(re.finditer(amount_pattern(old_amount), needle)) if old_amount else []
        if not numbers:
            if needle not in content:
                return None
            continue
        if len(numbers) != 1:
            if needle not in content:
                return None
            new_amounts.add(old_amount)
            continue
        # A new price is accepted only in the same full reviewed tariff context,
        # when this context uniquely identifies the amount (not a different ticket).
        match = numbers[0]
        pattern = re.escape(needle[:match.start()]) + r'(?<![0-9])([1-9][0-9]{0,2}[ .]?[0-9]{3})(?![0-9])' + re.escape(needle[match.end():])
        found = {int(re.sub(r'[ .]', '', n)) for n in re.findall(pattern, content)}
        if len(found) != 1:
            return None
        new_amounts.update(found)
    if len(new_amounts) > 1 or (old_amount and not new_amounts):
        return None
    amount = next(iter(new_amounts), None)
    if amount and amount != old_amount:
        display, count = re.subn(amount_pattern(old_amount), f'{amount:,}'.replace(',', ' '), display, count=1)
        if count != 1:
            return None
    return display, amount


def topic_excerpt(page, kind):
    lines = page['lines']
    excerpts = []
    for i, line in enumerate(lines):
        section = ' '.join(lines[max(0, i-2):i+3])
        if kind == 'price':
            relevant = PRICE.search(section) and PRICE_SUBJECT.search(fold(line))
        else:
            relevant = TIME.search(line) and HOURS_SUBJECT.search(fold(section))
        if relevant:
            excerpts.append(clean(section)[:260])
    return excerpts[:45]


def verify_rule(kind, rule, pages, old, now, today):
    # A curated source cannot silently fall back to a general homepage.
    chosen = rule.get('url')
    if not chosen and pages:
        chosen = max(pages, key=lambda u: link_score(u, '', kind))
    page = pages.get(chosen)
    base = {k: old.get(k) for k in ('verifiedAt', 'value', 'verifiedSourceUrl', 'amountHuf', 'validFrom', 'validThrough', 'verificationMethod')}
    base = {k: v for k,v in base.items() if v is not None or k in ('verifiedAt','value')}
    old_request = old.get('requestedUrl') or old.get('sourceUrl')
    base.update(sourceUrl=chosen, attemptedAt=now, fetchedAt=old.get('fetchedAt') if old_request == chosen else None)
    if rule.get('supportUrl'):
        base['supportUrl'] = rule['supportUrl']
    if old.get('sourceFingerprint'):
        base['sourceFingerprint'] = old['sourceFingerprint']
    if not chosen:
        return {**base, 'status': 'missing_source', 'note': 'Nincs azonosított üzemeltetői forrás.'}
    if not page or page['error']:
        msg = page['error'] if page else 'A forrás domainje nincs az üzemeltetőhöz rendelve.'
        note = 'A forrás nem olvasható: ' + msg
        if base.get('verificationMethod') == 'manual':
            note += ' Az utolsó értéket az üzemeltető honlapján kézzel ellenőriztük.'
        return {**base, 'status': 'unavailable', 'note': note}
    base.update(fetchedAt=now, sourceUrl=page['url'])
    if chosen != page['url']:
        base['requestedUrl'] = chosen
    excerpts = topic_excerpt(page, kind)
    fingerprint = hashlib.sha256('\n'.join(excerpts).encode()).hexdigest()[:20] if excerpts else None
    if fingerprint:
        base['sourceFingerprint'] = fingerprint
    parent = pages.get(rule.get('linkedFrom')) or {}
    linked = not rule.get('linkedFrom') or (not parent.get('error') and canonical(chosen) in parent.get('references', []))
    supported = True
    if rule.get('supportUrl') or rule.get('supportChecks'):
        support = pages.get(rule.get('supportUrl')) or {}
        extra = fold(clean(' '.join(support.get('lines', []))))
        supported = bool(not support.get('error') and rule.get('supportChecks') and
                         all(fold(clean(check)) in extra for check in rule['supportChecks']))
    proof = confirmed(rule, page, today) if linked and supported else None
    if proof:
        value, amount = proof
        changed = old.get('value') is not None and old['value'] != value
        base.update(value=value, verifiedAt=now, verifiedSourceUrl=page['url'])
        base.pop('amountHuf', None)
        base.pop('validFrom', None)
        base.pop('validThrough', None)
        base.pop('verificationMethod', None)
        if amount:
            base['amountHuf'] = amount
        if rule.get('validFrom'):
            base['validFrom'] = rule['validFrom']
        if rule.get('validThrough'):
            base['validThrough'] = rule['validThrough']
        if rule.get('dayTicketTemplate') and amount:
            base['dayTicketTemplate'] = rule['dayTicketTemplate']
        return {**base, 'status': 'changed' if changed else 'verified',
                'note': 'Az üzemeltető forrása megerősíti a feltüntetett díjat vagy jegyváltási feltételeket.' if kind == 'price'
                        else 'Az üzemeltető forrásában az érintett fürdőrész és a nyitvatartás azonosítható.'}
    if rule.get('validThrough', '9999-12-31') < today:
        reason = 'A korábban ellenőrzött időszak lejárt.'
    elif not linked:
        reason = 'Az üzemeltető adatlapján a korábbi dokumentum hivatkozása nem igazolható.'
    elif not supported:
        reason = 'A kiegészítő üzemeltetői forrásból az időszak feltételei nem igazolhatók.'
    elif rule.get('assetUrl') and page.get('assetDigests', {}).get(referenced_asset(rule, page)) != rule.get('assetSha256'):
        reason = 'A korábban ellenőrzött fájl tartalma vagy hivatkozása megváltozott, vagy a fájl nem olvasható.'
        if page.get('assetDigests', {}).get(referenced_asset(rule, page)):
            base['changeDetected'] = True
    elif rule.get('checks'):
        reason = 'A korábbi adatot az üzemeltető oldalán nem lehetett ugyanabban az összefüggésben megerősíteni.'
    else:
        reason = rule.get('reviewNote') or ('A jegytípus és az érvényes tarifa nem igazolt.' if kind == 'price' else
                                           'A látogatható fürdőrész teljes, érvényes nyitvatartása nem igazolt.')
    if fingerprint and old.get('sourceFingerprint') and old['sourceFingerprint'] != fingerprint:
        reason += ' A kapcsolódó forrásszöveg változott.'
        base['changeDetected'] = True
    return {**base, 'status': 'uncertain', 'note': reason + ' Kézi ellenőrzés szükséges.'}


def result(kind, bath, cfg, pages, old, now, today):
    rule = cfg.get(kind, {})
    base = verify_rule(kind, rule, pages, old, now, today)
    previous = {(p['validFrom'], p.get('validThrough')): p for p in old.get('periods', [])}
    periods = []
    # Keep the last dated evidence if the ordinary tariff has also expired.
    # Otherwise a gap after a holiday could show an even older historical price.
    expired = [p for p in previous.values() if p.get('value') and p.get('validThrough')
               and base.get('validThrough', '9999-12-31') < p['validThrough'] < today]
    if expired:
        periods.append(max(expired, key=lambda p: p['validThrough']))
    for period in rule.get('periods', []):
        start, end = period['validFrom'], period.get('validThrough')
        if end and end < today:
            continue
        # Verify the published terms today for the date when they actually apply.
        # Keep each period's last verified value separate from the ordinary terms.
        entry = verify_rule(kind, period, pages, previous.get((start, end), {}), now, max(today, start))
        entry['validFrom'] = start
        if end:
            entry['validThrough'] = end
        periods.append(entry)
    if periods:
        base['periods'] = periods
    return base


def source_configs():
    configs = {}
    primary = ROOT/'scripts/check-operations-sources.json'
    for path in [primary, *sorted(primary.parent.glob('check-operations-sources-*.json'))]:
        for bath_id, cfg in read_json(path, {}).items():
            configs.setdefault(bath_id, {}).update(cfg)
    return configs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--inspect-dir', type=Path, help='Private temporary directory for source review')
    parser.add_argument('--output', type=Path, default=ROOT/'data/operations.json')
    parser.add_argument('--bath', action='append', metavar='ID', help='Recheck one bath in a complete existing snapshot (repeatable)')
    args = parser.parse_args()
    baths = read_json(ROOT/'data/baths.json', [])
    configs = source_configs()
    snapshot = read_json(args.output, {})
    previous = snapshot.get('records', {})
    if args.bath:
        bath_ids = {b['id'] for b in baths}
        if not set(args.bath) <= bath_ids or set(previous) != bath_ids:
            parser.error('--bath requires valid bath IDs and an existing complete snapshot')
        baths = [b for b in baths if b['id'] in args.bath]
    now = timestamp()
    today = dt.datetime.fromisoformat(now.replace('Z','+00:00')).astimezone(ZoneInfo('Europe/Budapest')).date().isoformat()
    def task(bath):
        bid = bath['id']
        cfg = configs.get(bid, {})
        pages = collect(bath, cfg, today)
        if args.inspect_dir:
            args.inspect_dir.mkdir(parents=True, exist_ok=True)
            out = args.inspect_dir/(bid + '.json')
            out.write_text(json.dumps(pages, ensure_ascii=False))
        fields = {k: result(k, bath, cfg, pages, previous.get(bid, {}).get(k, {}), now, today) for k in FIELDS}
        return bid, fields
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
        refreshed = dict(pool.map(task, baths))
    records = {**previous, **refreshed} if args.bath else refreshed
    with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=args.output.parent, delete=False) as out:
        json.dump({'checkedAt': snapshot['checkedAt'] if args.bath else now, 'records': records}, out, ensure_ascii=False, indent=2)
        out.write('\n')
    os.chmod(out.name, 0o644)
    os.replace(out.name, args.output)
    for k in FIELDS:
        counts = {}
        for record in records.values():
            field = record[k]
            active = next((p for p in field.get('periods', []) if p['validFrom'] <= today <= p.get('validThrough', '9999-12-31')), field)
            status = active['status']
            counts[status] = counts.get(status, 0) + 1
        print(k, counts)


if __name__ == '__main__':
    main()
