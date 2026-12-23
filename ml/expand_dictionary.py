"""Expand private feature cache without replacing any original model files."""
import os
for variable in ("OPENBLAS_NUM_THREADS","MKL_NUM_THREADS","OMP_NUM_THREADS"):
    os.environ[variable]="2"
import csv, hashlib, io, re, zipfile, json
from pathlib import Path
from collections import defaultdict
import numpy as np
from oral_photo_research import embed, prepare, root, torch
torch.set_num_threads(2)
out=Path(__file__).resolve().parent/'artifacts'/'dictionary-expanded'
out.mkdir(exist_ok=True)
base=out.parent/'dictionary-pilot'
with np.load(root/'photo_pilot_v2'/'features.npz') as data:
    old=data['rows']
    features=[data['x']]
known=set(old[:,4])
used=set(old[:,3])
with (root/'image_inventory.csv').open(encoding='utf8') as f:
    items=[r for r in csv.DictReader(f) if r['annotation']=='raw candidate']
owners=defaultdict(set)
for r in items:
    ids=tuple(set(re.findall(r"SMITA[0-9]{5}(?![0-9])",r['archive_path'])))
    owners[r['size'],r['crc32']].add((ids,r['folder_label'][:2]))
info={}
with (base/'index.jsonl').open(encoding='utf8') as f:
    for line in f:
        row=json.loads(line)
        if row['eligible_for_review']: info[row['path']]=row
archive={s:zipfile.ZipFile(root/(s+'.zip')) for s in ['smart','code']}
groups=defaultdict(list)
for r in items:
    path=r['archive_path']
    if path in used or not info[path]['view']: continue
    hits=owners[r['size'],r['crc32']]
    if len(hits)!=1:continue
    (ids,kind),=hits
    if len(ids)!=1:continue
    groups[(kind,r['source'],info[path]['view'])].append((ids[0],r))
rng=np.random.default_rng(42)
for v in groups.values(): rng.shuffle(v)
rows=[];batch=[];pids=set()
while len(rows)<256 and any(groups.values()):
    for group,items in sorted(groups.items(),reverse=True):
        if not items or len(rows)>=256:continue
        pid,r=items.pop()
        if pid in pids:continue
        name=r['archive_path']
        b=archive[r['source']].read(name)
        h=hashlib.sha256(b).hexdigest()
        if h in known:continue
        try: photo=prepare(io.BytesIO(b))
        except (OSError,ValueError): continue
        batch.append(photo)
        rows.append((pid,str(int(group[0])),group[1],name,h))
        pids.add(pid);known.add(h)
        if len(batch)>=16:
            features.append(embed(batch));batch=[]
            print(len(rows),flush=True)
if batch:features.append(embed(batch))
np.savez(out/'features.npz',x=np.vstack(features),rows=np.vstack([old,np.array(rows)]))
