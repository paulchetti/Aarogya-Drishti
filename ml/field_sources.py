"""Local research only. Keep only original photos with a resolvable coded source."""
from pathlib import Path
from collections import Counter
import hashlib,io,json,re,zipfile
import numpy as np
from PIL import Image,ImageOps
from train_public_binary import ROOT,dhash
from fetch_oraltri import DEST

RAW=DEST.parent
CACHE=ROOT/'data/oral-screening/processed/field-multi.npz'
SITES=['DT','VT','LB','RB','UL','LL','UA','LA']
def records():
    for src,file,md5 in [('smart','smart.zip','27db67d29be86f4f18ec155b4f0159fe'),('code','code-v1.zip','623977ef850839f85aa7dca4e1733e18')]:
        with (RAW/file).open('rb') as stream:
            assert hashlib.file_digest(stream,'md5').hexdigest()==md5
        with zipfile.ZipFile(RAW/file) as z:
            for name in sorted(z.namelist()):
                path=Path(name)
                if path.suffix.lower() not in ('.jpg','.jpeg','.png'):continue
                folder=path.parent.name
                if src=='smart' and '/01. Unannotated/' not in name:continue
                if src=='code' and not folder.lower().startswith('unann'):continue
                match=re.fullmatch(r'SMITA(\d+)[_-][A-Z]+[_-]([A-Z]{2})(?:\d+| \(\d+\))?',path.stem.upper())
                if not match or match[2] not in SITES:continue
                label=SITES.index(match[2])
                if src=='smart' and int(folder[:2])!=label+1:continue
                yield z.read(name),src,match[1],label
    meta=json.loads((RAW/'3271625.json').read_text())
    for item in meta['files']:
        path=RAW/item['key']
        assert 'md5:'+hashlib.md5(path.read_bytes()).hexdigest()==item['checksum']
        if path.stem=='raw_negative':continue
        with zipfile.ZipFile(path) as z:
            for name in sorted(z.namelist()):
                if name.endswith('.jpg'):
                    yield z.read(name),path.stem,path.stem,-1

def build():
    sources,ids,sites,images,hashes=[],[],[],[],[]
    for data,src,pid,label in records():
        with Image.open(io.BytesIO(data)) as f:
            im=ImageOps.exif_transpose(f).convert('RGB')
        images.append(np.array(im.resize((128,128),Image.Resampling.BILINEAR)))
        hashes.append((dhash(im),dhash(ImageOps.mirror(im))))
        sources.append(src)
        ids.append(pid)
        sites.append(label)
        if len(images)%500==0:print('loaded',len(images),flush=True)
    sources,ids,sites=map(np.array,(sources,ids,sites))
    split=np.where(np.isin(sources,['code','raw_left_hand']),'test',np.where(sources=='raw_fist','valid','train'))
    for pid in set(ids[sources=='smart']):
        if int(hashlib.sha256(pid.encode()).hexdigest()[:8],16)%5==0:
            split[(sources=='smart')&(ids==pid)]='valid'
    # Discard training-side matches to test images, including nearby frames in gesture sequences.
    remove=set()
    for i,(a,b) in enumerate(hashes):
        for j in range(i):
            if split[i]==split[j]:continue
            c,d=hashes[j]
            if min((a^c).bit_count(),(b^c).bit_count())<=5:
                remove.add(i if split[i]>split[j] and split[j]=='test' or split[i]=='train' else j)
    split[list(remove)]='omit'
    print(Counter(zip(sources,split)),flush=True)
    np.savez(CACHE,x=np.stack(images),site=sites,src=sources,group=ids,split=split)

if __name__=='__main__':
    build()
