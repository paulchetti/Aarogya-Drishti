"""Audit class-dimension confounding on the same filtered Bangladesh clinic split."""
from collections import Counter, defaultdict
import io,json,zipfile
from pathlib import Path

import numpy as np
from PIL import Image
from sklearn.metrics import balanced_accuracy_score

root=Path(__file__).resolve().parents[1]
out=root/'ml/artifacts/bmi-study'
cohort=np.load(out/'cohort.npz')
with zipfile.ZipFile(root/'data/oral-screening/raw/public-v2/bmi.zip') as source:
    buf=io.BytesIO(source.read(source.namelist()[0]))
rows=[]
with zipfile.ZipFile(buf) as z:
    for i,name in enumerate(sorted(n for n in z.namelist() if not n.endswith('/')),323):
        if not cohort['keep'][i]:continue
        site,label=name.split('/')[1:3]
        truth=int(label=='Cancer')
        assert truth==cohort['y'][i] and site==cohort['sites'][i]
        with Image.open(io.BytesIO(z.read(name))) as im:
            rows.append((site,truth,im.size))
all_sizes=defaultdict(Counter)
train=defaultdict(Counter)
for site,y,size in rows:
    all_sizes[size][y]+=1
    if site not in ('Mitford Hospital','Reshmi Dental'):
        train[size][y]+=1
test=[(y,size) for site,y,size in rows if site=='Mitford Hospital']
pred=[int(train[size][1]>train[size][0]) for y,size in test]
result=dict(unique_sizes=len(all_sizes),sizes_with_only_one_label=sum(len(v)==1 for v in all_sizes.values()),
            test=len(test),seen_sizes=sum(bool(train[size]) for y,size in test),
            dimension_only_balanced_accuracy=balanced_accuracy_score([y for y,size in test],pred),
            rule='Majority training label at identical original width and height. Unseen sizes or ties default to non-cancer.')
(out/'shortcut-check.json').write_text(json.dumps(result,indent=2))
print(result)
