"""Check that each Hungarian guest-page link still leads to the chosen venue."""
import concurrent.futures
import json
import os
import re
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

FILE = Path(__file__).resolve().parents[1] / 'data/review-links.json'
HOSTS = {'szallas.hu', 'ittjartam.hu'}


def venue_key(url):
    address = urlsplit(url)
    domain = (address.hostname or '').removeprefix('www.')
    path = address.path.rstrip('/')
    if address.scheme not in ('http', 'https') or domain not in HOSTS:
        return None
    if domain == 'szallas.hu':
        # This lodging page also covers the Baráthegyi Gyógyház on site.
        if path == '/barathegyi-panzio-pecsvarad':
            return (domain, path)
        venue = re.fullmatch(r'/programok/[^/]+-p(\d+)', path)
        return (domain, venue[1]) if venue else None
    return (domain, path) if len(path.strip('/').split('/')) == 3 else None


class MovedPage(Exception):
    pass


class VenueRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if venue_key(newurl) != venue_key(req.full_url):
            raise MovedPage()
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def check(record):
    url = record['url']
    now = datetime.now(timezone.utc).date().isoformat()
    result = {**record, 'checkedAt': now}
    try:
        if not venue_key(url):
            raise MovedPage()
        request = Request(url, method='GET', headers={'User-Agent': 'GyogyfurdokForrasellenor/1.0'})
        with build_opener(VenueRedirect()).open(request, timeout=12) as response:
            if response.headers.get_content_type() != 'text/html':
                raise MovedPage()
            result.update(status='reachable', lastReachedAt=now)
    except MovedPage:
        result['status'] = 'moved'
    except HTTPError as exc:
        if exc.code in (401, 403, 429):
            result['status'] = 'restricted'
        else:
            result['status'] = 'moved' if exc.code in (404, 410) else 'unavailable'
    except (TimeoutError, OSError, URLError):
        result['status'] = 'unavailable'
    return result


if __name__ == '__main__':
    data = json.loads(FILE.read_text())
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        checked = pool.map(check, data['records'].values())
        data['records'] = dict(zip(data['records'], checked))
    with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=FILE.parent, delete=False) as out:
        json.dump(data, out, ensure_ascii=False, indent=2)
        out.write('\n')
    os.replace(out.name, FILE)
    from collections import Counter
    print(dict(Counter(row['status'] for row in data['records'].values())))
