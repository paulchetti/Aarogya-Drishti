"""Collect explicit region descriptors for human review. Never infer negatives from omissions."""
import collections
import csv
import hashlib
import json
import re
import zipfile
from pathlib import Path
from field_sources import RAW,CACHE

def descriptors(text):
    values={}
    for line in text.lower().splitlines():
        if ':' not in line:continue
        k,v=line.split(':',1)
        key=k.strip().replace('colour','color')
        if key in ('color','surface texture','margin') and v.strip():
            values[key]=v.strip()
    if not values:return {}
    color=values.get('color','')
    surface=values.get('surface texture','')
    for i,word in enumerate(['white','red']):
        if re.search(r'\b'+word+r'\b',color) and not re.search(r'\b(no|not|without)\b',color):
            values['feature'+str(i)]='1'
    if surface=='ulcerated':values['feature2']='1'
    if surface=='raised':values['feature3']='1'
    if surface in ('rough','corrugate','wrinkled','irregular'):values['feature4']='1'
    return values


def main():
    out=CACHE.parent/'features'
    out.mkdir(exist_ok=True)
    rows=[]
    counts=collections.Counter()
    with zipfile.ZipFile(RAW/'code-v1.zip') as z:
        originals=collections.defaultdict(list)
        for name in z.namelist():
            path=Path(name)
            if path.parent.name.lower().startswith('unann') and path.suffix.lower() in ('.jpeg','.jpg','.png'):
                originals[path.name.lower()].append(name)
        for name in z.namelist():
            if not name.endswith('.json'):continue
            for item in json.loads(z.read(name)).values():
                matches=originals[item['filename'].lower()]
                if len(matches)!=1:
                    counts['unmatched_records']+=1
                    continue
                for index,r in enumerate(item['regions']):
                    values=descriptors('\n'.join(str(v) for v in r['region_attributes'].values()))
                    if not values:continue
                    image=z.read(matches[0])
                    rows.append(dict(sha256=hashlib.sha256(image).hexdigest(),region=index,
                                     bounds=json.dumps(r['shape_attributes']),reviewed='no',**values))
    fields=['sha256','region','bounds','color','surface texture','margin']+['feature'+str(i) for i in range(6)]+['reviewed']
    with (out/'code-descriptors.csv').open('w',newline='',encoding='utf8') as f:
        writer=csv.DictWriter(f,fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)
    counts.update(regions=len(rows),images=len({r['sha256'] for r in rows}))
    for i in range(6):
        counts[f'candidate_feature{i}']=sum(r.get(f'feature{i}')=='1' for r in rows)
    (out/'summary.json').write_text(json.dumps(counts,indent=2))
    print(counts)

if __name__=='__main__':
    main()
