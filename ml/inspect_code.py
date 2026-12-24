"""Read the CODE archive directory and print aggregate counts, never photos."""
from collections import Counter
from io import BytesIO
from pathlib import Path
import re
import urllib.request
import zipfile

from fetch_code import URL, SIZE, ROOT


class Tail(BytesIO):
    """Preserve absolute byte offsets needed by ZIP64."""
    def tell(self):
        return super().tell() + self.offset

    def seek(self, offset, whence=0):
        if not whence:
            offset -= self.offset
        return super().seek(offset, whence) + self.offset


def inspect():
    archive = ROOT / 'CODE-v5.zip'
    if not archive.exists():
        start = SIZE - (12 << 20)
        req = urllib.request.Request(URL, headers={'Range': f'bytes={start}-{SIZE-1}'})
        with urllib.request.urlopen(req,timeout=60) as response:
            if response.headers.get('Content-Range') != f'bytes {start}-{SIZE-1}/{SIZE}':
                raise ValueError('Unexpected central directory response')
            archive = Tail(response.read())
            archive.offset = start
    with zipfile.ZipFile(archive) as z:
        paths = [Path(f.filename) for f in z.infolist() if not f.is_dir()]
        print('file types',Counter(p.suffix.lower() for p in paths))
        print('depths', Counter(len(p.parts) for p in paths))
        codes = {m.group().upper() for p in paths if (m := re.search(r'SMITA[0-9]+',p.name,re.I))}
        print('Distinct SMITA identifiers',len(codes))
        for depth in range(6):
            parts = Counter(re.sub(r'\d+', '#', p.parts[depth]) for p in paths if len(p.parts)>depth+1)
            print('Folder groups at depth',depth,[(k,n) for k,n in parts.most_common(20) if n>=8])


if __name__ == '__main__':
    inspect()
