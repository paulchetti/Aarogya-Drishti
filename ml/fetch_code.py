"""Acquire the pinned CODE v5 ZIP into a dedicated Docker /data mount.

Use python -B /fetch_code.py with data/oral-screening/raw/code mounted at /data.
No extraction or training. Previous ZIP versions overlap and are excluded.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import time
import urllib.request
import zipfile

ROOT = Path('/data')
DOI = '10.6084/m9.figshare.30550889.v5'
FILE_ID = 63678276
URL = f'https://ndownloader.figshare.com/files/{FILE_ID}'
SIZE = 6611416176
EXPECTED = 'f5bae81f016adcb59d32667024c0561b'


def metadata():
    with urllib.request.urlopen('https://api.datacite.org/dois/' + DOI, timeout=30) as response:
        record = json.load(response)['data']['attributes']
    if not any(r.get('rightsIdentifier') == 'cc-by-4.0' for r in record['rightsList']):
        raise ValueError('Unexpected DataCite license')
    with urllib.request.urlopen('https://api.figshare.com/v2/articles/30550889/versions/5', timeout=30) as response:
        article = json.load(response)
    item = next(f for f in article['files'] if f['id'] == FILE_ID)
    if (article['doi'] != DOI or article['is_embargoed'] or item['download_url'] != URL
            or item['size'] != SIZE or item['computed_md5'] != EXPECTED):
        raise ValueError('Figshare release differs from expected public ZIP')
    attribution = dict(doi=DOI, authors=[a['name'] for a in record['creators']],
                       title=record['titles'][0]['title'], rights=record['rightsList'],
                       source=item, changes='Original ZIP unmodified')
    (ROOT / 'attribution.json').write_text(json.dumps(attribution, indent=2), encoding='utf-8')


def download(part):
    # Resume using a fresh Figshare redirect to avoid stale signed storage URLs.
    failures = 0
    while True:
        start = part.stat().st_size if part.exists() else 0
        if start == SIZE:
            return
        if start > SIZE:
            raise ValueError('Partial file exceeds expected size')
        req = urllib.request.Request(URL, headers={'Range': f'bytes={start}-'})
        try:
            with urllib.request.urlopen(req, timeout=90) as response:
                if response.status == 206:
                    if response.headers.get('Content-Range') != f'bytes {start}-{SIZE-1}/{SIZE}':
                        raise ValueError('Incorrect byte range')
                elif response.status != 200 or start != 0:
                    raise ValueError('Resume unsupported by the server')
                if int(response.headers.get('Content-Length', SIZE-start)) != SIZE-start:
                    raise ValueError('Unexpected response length')
                with part.open('ab') as stream:
                    while block := response.read(1024*1024):
                        if stream.tell() + len(block) > SIZE:
                            raise ValueError('Oversized response')
                        stream.write(block)
                        if stream.tell() // (128<<20) != (stream.tell()-len(block)) // (128<<20):
                            print(f'{stream.tell()} / {SIZE} bytes', flush=True)
                    if stream.tell() == start:
                        raise OSError('No progress')
        except OSError as exc:
            failures += 1
            print(f'Retry {failures}: {type(exc).__name__} {getattr(exc, "code", "")}', flush=True)
            if failures >= 5:
                raise
            time.sleep(3*failures)


def main():
    metadata()
    dest = ROOT / 'CODE-v5.zip'
    part = dest if dest.exists() else ROOT / 'CODE-v5.zip.part'
    if part != dest:
        download(part)
    with part.open('rb') as stream:
        if hashlib.file_digest(stream, 'md5').hexdigest() != EXPECTED:
            raise ValueError('Figshare checksum mismatch')
    with zipfile.ZipFile(part) as archive:
        names = [f.filename for f in archive.infolist() if not f.is_dir()]
        print('Verified ZIP. Aggregate member counts:', {
            ext: sum(n.lower().endswith(ext) for n in names) for ext in ('.jpg','.jpeg','.json','.xlsx')
        }, flush=True)
        print('Distinct SMITA codes in filenames:', len(set(re.findall(r'SMITA[0-9]+', '\n'.join(names), re.I))))
    if part != dest:
        os.replace(part, dest)


if __name__ == '__main__':
    main()
