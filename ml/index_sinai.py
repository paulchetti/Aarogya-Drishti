"""Index the unmodified SinaiU pathology archive separately from phone images."""
from pathlib import Path
import csv,hashlib,io,json,zipfile
from collections import Counter
from PIL import Image

base=Path(__file__).resolve().parents[1]/'data/oral-screening'
archive=base/'raw/public-v2/SinaiU-OMP-v1.zip'
out=base/'processed/sinai-pathology'
out.mkdir(parents=True,exist_ok=True)
records=[]
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None
    annotation,=[n for n in z.namelist() if n.endswith('.csv')]
    labels={}
    for row in csv.reader(io.StringIO(z.read(annotation).decode('utf-8-sig'))):
        if not row or not row[0]:continue
        key=row[1].strip()+'-'+Path(row[0].strip()).stem.casefold()
        if key in labels:raise ValueError('Duplicate ID')
        labels[key]=row
    counts=Counter()
    for name in sorted(z.namelist()):
        if '/Images/' not in name or name.endswith('/'):continue
        path=Path(name)
        raw=z.read(name)
        key=path.parent.name[6]+'-'+path.stem.casefold()
        label=labels.get(key)
        folder=path.parent.name
        counts[folder]+=1
        with Image.open(io.BytesIO(raw)) as image:
            image.load()
            records.append(dict(file=name,id=key,class_folder=folder,width=image.width,height=image.height,
                                sha256=hashlib.sha256(raw).hexdigest(),
                                csv_agrees=bool(label and label[1].strip()==folder[6]),
                                filename_matches=bool(label and label[0].strip()==path.name)))
seen={}
for entry in records:
    key=entry['sha256']
    entry['duplicate_of']=seen.get(key,'')
    seen.setdefault(key,entry['id'])
with (out/'manifest.csv').open('w',newline='',encoding='utf8') as f:
    writer=csv.DictWriter(f,fieldnames=records[0])
    writer.writeheader()
    writer.writerows(records)
with archive.open('rb') as f:
    checksum=hashlib.file_digest(f,'sha256').hexdigest()
summary=dict(source='https://doi.org/10.17632/y9cjhmf8rz.1',authors='Mohamed Hammad et al. (2026)',license='CC BY 4.0',
             scope='Histology only. Excluded from smartphone screening.',sha256=checksum,counts=counts,decoded=len(records),
             csv_ids=len(labels),csv_disagreements=sum(not r['csv_agrees'] for r in records),
             filename_differences=sum(not r['filename_matches'] for r in records),
             exact_duplicates=len(records)-len(set(r['sha256'] for r in records)))
(out/'audit.json').write_text(json.dumps(summary,indent=2))
print(summary)
