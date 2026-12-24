"""Read only headers and aggregate counts of local SMART-OM. No image export."""
from pathlib import Path
import io, zipfile, re, hashlib, json, shutil, urllib.request
from collections import Counter
import xml.etree.ElementTree as ET

def sheet(blob):
    with zipfile.ZipFile(io.BytesIO(blob)) as book:
        strings=[''.join(v.itertext()) for v in ET.fromstring(book.read('xl/sharedStrings.xml'))]
        for filename in sorted(book.namelist()):
            if not re.fullmatch(r'xl/worksheets/sheet\d+.xml',filename):continue
            rows=[]
            for row in ET.fromstring(book.read(filename)).findall('.//{*}row'):
                data={}
                for c in row.findall('{*}c'):
                    v=c.findtext('{*}v')
                    if v is None:continue
                    key=re.sub('[0-9]','',c.get('r'))
                    data[key]=(strings[int(v)] if c.get('t')=='s' else v).strip()
                if data: rows.append(data)
            if rows:yield rows

def acquire():
    """Run in Docker. Mount public-v2 read-only at /data and raw/alternate at /alternate."""
    out = Path('/alternate')
    doi = '10.6084/m9.figshare.31341790.v1'
    with urllib.request.urlopen('https://api.datacite.org/dois/' + doi, timeout=30) as response:
        record = json.load(response)['data']['attributes']
    rights = record['rightsList']
    if not any(item.get('rightsIdentifier') == 'cc-by-4.0' for item in rights):
        raise ValueError('Check dataset permissions before proceeding')
    path = Path('/data/smart.zip')
    if not path.exists():
        path = out/'smart.zip'
    temporary = out/'smart.zip.partial'
    candidate = path if path.exists() else temporary
    if candidate == temporary:
        with urllib.request.urlopen('https://ndownloader.figshare.com/files/61924579',timeout=90) as src, temporary.open('xb') as dest:
            shutil.copyfileobj(src,dest)
    with candidate.open('rb') as handle:
        if hashlib.file_digest(handle,'md5').hexdigest() != '27db67d29be86f4f18ec155b4f0159fe':
            raise ValueError('Unexpected archive checksum')
    if candidate == temporary:
        temporary.rename(path)
    with path.open('rb') as handle:
        digest = hashlib.file_digest(handle,'sha256').hexdigest()
    summary = dict(doi=doi, creators=[c['name'] for c in record['creators']], rights=rights,
                   archive=str(path),sha256=digest,classes=[],
                   limitations='Clinical labels only. Prefix counts are not verified patient identities. Exclude ambiguous filenames.')
    with zipfile.ZipFile(path) as z:
        images=[Path(n).stem.upper() for n in z.namelist() if '/01. Unannotated/' in n and n.lower().endswith(('.jpg','.jpeg','.png'))]
        counts=Counter(images)
        summary.update(originals=len(images), unique_stems=len(counts))
        for name in z.namelist():
            if '/01. Descriptors' in name:
                book=z.read(name)
                with zipfile.ZipFile(io.BytesIO(book)) as workbook:
                    labels=[s.get('name') for s in ET.fromstring(workbook.read('xl/workbook.xml')).findall('.//{*}sheet')]
                for label,rows in zip(labels,sheet(book),strict=True):
                    filenames=[r.get('B','').upper() for r in rows[1:]]
                    groups=[re.match(r'SMITA(\d+)',s) for s in filenames]
                    summary['classes'].append(dict(label=label, rows=len(filenames),
                        coded_groups=len({m[1] for m in groups if m}), unparsed=groups.count(None),
                        unique_original_matches=sum(counts[s]==1 for s in filenames)))
    (out/'smart-audit.json').write_text(json.dumps(summary,indent=2),encoding='utf8')
    print(summary['classes'])

if __name__=='__main__':
    acquire()
