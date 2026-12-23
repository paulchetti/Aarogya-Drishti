'''Private research only. Use the existing frozen MobileNet feature cache.'''
import os, json, csv, zipfile, collections, re, io
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold
from sklearn.metrics import balanced_accuracy_score, confusion_matrix

root = Path(os.environ['LOCALAPPDATA'])/'OralResearch'
expanded = os.environ.get('ORAL_EXPANDED') == '1'
out = Path(__file__).parent/'artifacts'/('dictionary-expanded' if expanded else 'dictionary-pilot')
out.mkdir(exist_ok=True)
d = json.loads((out.parents[2]/'aarogya-drishti-ai/oncology_dictionary.json').read_text(encoding='utf8'))['research_images']
with open(root/'image_inventory.csv',encoding='utf8') as fh:
    items = list(csv.DictReader(fh))
archives = {s:zipfile.ZipFile(root/(s+'.zip')) for s in d['sources']}
def key(s,name,size):
    return s,Path(name).name,str(size)
index = collections.defaultdict(list)
for r in items:
    if r['annotation']=='raw candidate':
        index[key(r['source'],r['archive_path'],r['size'])].append(r)
quality, masks = {}, {}
stats = collections.Counter()
for s,z in archives.items():
    for n in z.namelist():
        if not n.endswith('.json') or (s=='smart' and 'Lesion annotation' not in n): continue
        try:
            data=json.loads(z.read(n))
        except (ValueError,UnicodeError):
            stats['unreadable_json']+=1
            continue
        for img in data.get('_via_img_metadata',data).values():
            if not isinstance(img,dict) or not img.get('regions'): continue
            hits=index.get(key(s,img.get('filename',''),img.get('size')),[])
            if len(hits)!=1: continue
            name=hits[0]['archive_path']
            if s=='code':
                tags={str(v).strip().lower() for r in img['regions'] for v in r['region_attributes'].values()}
                quality.setdefault(name,set()).update(tags.intersection(d['quality_annotations']))
            else:
                polys=[r['shape_attributes'] for r in img['regions'] if r['shape_attributes']['name']=='polygon']
                if polys: masks[name]=polys
stats.update(raw_candidates=sum(map(len,index.values())),quality_matches=len(quality),polygon_matches=len(masks))
view_by_name={}
for hits in index.values():
    if len(hits)!=1: continue
    r=hits[0]
    path=r['archive_path']
    code=Path(path).stem.split('_')[-1].strip()
    if r['source']=='smart':
        label=path.split('/')[3][4:].strip().lower()
        code=next((k for k,v in d['views'].items() if v.lower()==label),None)
    if code in d['views']: view_by_name[path]=code
with open(out/'index.jsonl','w',encoding='utf8') as f:
    for r in items:
        path=r['archive_path']
        raw=r['annotation']=='raw candidate'
        print(json.dumps(dict(source=r['source'],path=path,eligible_for_review=raw,
            folder=d['folder_classes'].get(r['folder_label'][:2]) if raw else None,
            view=view_by_name.get(path),quality=sorted(quality[path]) if path in quality else None,
            polygons=masks.get(path))),file=f)
print(stats,flush=True)
cache=np.load(out/'features.npz' if expanded else root/'photo_pilot_v2/features.npz')
X,rows=cache['x'],cache['rows']
metrics={}
reports=[dict(research_only=True,clinical_decision=None) for _ in rows]
def fit(task,x,y,g,indices):
    y=np.asarray(y)
    labels=np.unique(y)
    print(task,collections.Counter(y.tolist()),flush=True)
    if len(labels)<2 or min(len(set(g[y==v])) for v in labels)<5: return
    pred=np.empty_like(y)
    for tr,te in GroupKFold(5).split(x,y,g):
        assert not set(g[tr]) & set(g[te])
        model=LogisticRegression(class_weight='balanced',max_iter=500,C=5).fit(x[tr],y[tr])
        pred[te]=model.predict(x[te])
    metrics[task]=dict(images=len(set(indices)),groups=len(set(g)),labels=labels.tolist(),
        balanced_accuracy=round(balanced_accuracy_score(y,pred),4),matrix=confusion_matrix(y,pred,labels=labels).tolist())
    if task!='location':
        for i,p in zip(indices,pred): reports[i][task]=str(p)
    else:
        for i,p in zip(indices,pred):
            reports[i].setdefault('experimental_grid_8x8',[]).append(int(p))
    model=LogisticRegression(class_weight='balanced',max_iter=500,C=5).fit(x,y)
    np.savez(out/(task+'.npz'),weights=model.coef_,bias=model.intercept_,classes=model.classes_)
    (out/'metrics.json').write_text(json.dumps(dict(stats=stats,models=metrics),indent=2))
    (out/'research_reports.json').write_text(json.dumps(reports))
for task in ['folder_class','site',*d['quality_annotations']]:
    ids=[]; y=[]
    for i,(_,label,s,name,_) in enumerate(rows):
        if task=='folder_class': value=d['folder_classes'][label.zfill(2)]
        elif task=='site': value=d['site_groups'].get(view_by_name.get(name))
        elif name in quality: value='annotated' if task in quality[name] else 'unmarked'
        else: continue
        if value:
            ids.append(i); y.append(value)
    fit(task,X[ids],y,rows[ids,0],ids)

# Exploratory spatial classifier on annotated images only, no clinical inference.
from oral_photo_research import net,torch,transform
tiles=[]; target=[]; ids=[]
for i,(_,_,s,name,_) in enumerate(rows):
    if name not in masks: continue
    with Image.open(io.BytesIO(archives[s].read(name))) as im:
        w,h=im.size
        if im.getexif().get(274,1)!=1: continue
        mask=Image.new('L',(256,256))
        for poly in masks[name]:
            points=list(zip(poly['all_points_x'],poly['all_points_y']))
            if len(points)>=3 and all(0<=x<=w and 0<=y<=h for x,y in points):
                ImageDraw.Draw(mask).polygon([(x*256/w,y*256/h) for x,y in points],fill=255)
        cells=np.asarray(mask.resize((8,8),Image.Resampling.BOX)).flatten()>=64
        if not cells.any(): continue
        im.draft('RGB',(300,300))
        with torch.inference_mode():
            fmap=net.features(transform(im.convert('RGB').resize((256,256)))[None])[0]
            tiles.append(torch.nn.functional.normalize(fmap.flatten(1).T).numpy())
        target.extend(cells.astype(int)); ids.extend([i]*64)
if tiles: fit('location',np.vstack(tiles),target,rows[ids,0],ids)
print(json.dumps(metrics))
