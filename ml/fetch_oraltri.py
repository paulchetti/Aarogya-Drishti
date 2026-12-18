"""Read selected original LabelMe records by ZIP byte range. Check each member CRC."""
import concurrent.futures
import json
import struct
import subprocess
import time
import zipfile
import zlib
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
DEST=ROOT/'data/oral-screening/raw/public-v2/tri'
URL='https://zenodo.org/records/15702341/files/OralTriD.zip?download=1'
SIZE=2947193833
START=2946800000


def read(start,end):
    data=subprocess.check_output(['curl.exe','--retry','2','--max-time','60','--max-filesize',str(end-start+1),
                                  '-fsSL','--range',f'{start}-{end}',URL])
    if len(data)!=end-start+1:
        raise ValueError('Wrong range length')
    return data


def download(info):
    path=DEST/Path(info.filename).name
    if path.is_file() and zlib.crc32(path.read_bytes())==info.CRC:
        return
    start=info.header_offset+START
    packet=read(start,start+info.compress_size+511)
    head=struct.unpack('<4s5H3I2H',packet[:30])
    pos=30+head[-2]+head[-1]
    if head[0]!=b'PK\x03\x04' or packet[30:30+head[-2]].decode()!=info.filename:
        raise ValueError('Unexpected ZIP member')
    data=packet[pos:pos+info.compress_size]
    if info.compress_type==8:
        data=zlib.decompress(data,-15)
    if zlib.crc32(data)!=info.CRC or not json.loads(data)['imageData']:
        raise ValueError('Invalid entry')
    path.write_bytes(data)
    time.sleep(1)


if __name__=='__main__':
    DEST.mkdir(exist_ok=True,parents=True)
    tail=DEST/'central-directory.bin'
    if not tail.exists():
        tail.write_bytes(read(START,SIZE-1))
    with zipfile.ZipFile(tail) as archive:
        groups=[sorted([x for x in archive.infolist() if f'/{code}/Annotations/' in x.filename
                        and x.filename.endswith('.json')],key=lambda x:x.compress_size)[:40] for code in ['OBU','OLK','OLP']]
        with concurrent.futures.ThreadPoolExecutor(4) as pool:
            for i,_ in enumerate(pool.map(download,[x for row in zip(*groups) for x in row]),1):
                if i%12==0:
                    print(i,flush=True)
