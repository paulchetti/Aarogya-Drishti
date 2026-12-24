"""Fetch unmodified publisher figures for private literature review only."""
import hashlib, io, json
from PIL import Image
from published_cases import fetch, out

doi='10.1186/s43163-026-01048-w'
record=dict(source='https://doi.org/'+doi,authors='M. Iyoda, T. Narukawa, I. Miyamoto et al. (2026)',
            license='https://creativecommons.org/licenses/by/4.0/',training=False,
            clinicalUse=False,status='literature_only',figures=[])
for number in (1,3):
    file=f'43163_2026_1048_Fig{number}_HTML.png'
    url='https://media.springernature.com/m685/springer-static/image/art%3A10.1186%2Fs43163-026-01048-w/MediaObjects/'+file
    data=fetch(url)
    with Image.open(io.BytesIO(data)) as im:
        if im.format!='PNG': raise ValueError('Unexpected media type')
        im.verify()
    record['figures'].append(dict(number=number,url=url,file=file,sha256=hashlib.sha256(data).hexdigest()))
    (out/file).write_bytes(data)
if len({entry['sha256'] for entry in record['figures']})!=2:
    raise ValueError('Repeated figure')
(out/'iyoda.json').write_text(json.dumps(record,indent=2))
print('Verified two distinct PNG files')
