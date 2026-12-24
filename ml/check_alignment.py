"""Offline only. Output contains aggregate counts and model fingerprints, never patient data."""
import csv, hashlib, json
from collections import Counter
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image

def read(name):
    return json.loads(Path(name).read_text(encoding='utf8'))

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

dictionary = read('dictionary.json')
labels = read('models/labels.json')
assert labels == ['NORMAL','BENIGN','OPMD_HIGH_RISK','SUSPICIOUS_MALIGNANCY']
groups = ['sub_sites','lesion_types','risk_factors','red_flag_rules','qa_knowledge_base']
counts = {}
for key in groups:
    ids = [item['id'] for item in dictionary[key]]
    assert all(ids) and len(ids) == len(set(ids))
    counts[key] = len(ids)

by_hash, first_split = {}, {}
def evaluate(folder, manifest):
    root = Path('models') / folder
    assert read(root/'labels.json') == labels
    model = root/'oral_screening.onnx'
    session = ort.InferenceSession(str(model), providers=['CPUExecutionProvider'])
    assert session.get_inputs()[0].name == 'image'
    assert session.get_inputs()[0].shape == [1,3,128,128]
    rows = list(csv.DictReader(Path('manifests',manifest).open(encoding='utf-8-sig')))
    files, partitions, groups_seen = set(), Counter(), {}
    matrix = np.zeros((4,4),dtype=int)
    shown = np.zeros((4,5),dtype=int)
    missing = Counter()
    source_map = Counter()
    moved = 0
    for row in rows:
        path = by_hash[row['sha256']] if folder else Path(row['image_path'].replace(chr(92),'/')).resolve()
        assert path.is_relative_to(Path('Oral Cancer Photos').resolve())
        digest = sha(path)
        assert digest == row['sha256'] and digest not in files
        files.add(digest)
        by_hash[digest] = path
        split = row['split']
        if first_split.setdefault(digest,split) != split: moved += 1
        partitions[split] += 1
        source_map[row['source_label'],row['label']] += 1
        if split == 'excluded':
            assert row['label'] == 'INDETERMINATE'
            continue
        assert split in ('train','valid','test')
        truth = labels.index(row['label'])
        if row.get('approved') != 'yes': missing['approval'] += 1
        if not row.get('patient_id','').strip(): missing['patient'] += 1
        group = row.get('group_id')
        if group: assert groups_seen.setdefault(group,split) == split
        with Image.open(path) as img:
            img.load()
            if split != 'test': continue
            pixels = np.asarray(img.convert('RGB').resize((128,128),Image.Resampling.BILINEAR))/255.
        tensor = ((pixels-[.485,.456,.406])/[.229,.224,.225]).transpose(2,0,1)[None].astype('float32')
        scores = session.run(['logits'],{'image':tensor})[0][0]
        assert scores.shape == (4,) and np.isfinite(scores).all()
        pred = int(scores.argmax())
        matrix[truth,pred] += 1
        share = 1/np.exp(scores.astype(float)-scores.max()).sum()
        shown[truth,pred if share >= .7 else 4] += 1
    assert all(matrix.sum(axis=1))
    balanced = float((matrix.diagonal()/matrix.sum(axis=1)).mean())
    saved = read(root/'metrics.json')['test_balanced_accuracy']
    return dict(sha256=sha(model), manifest=manifest, rows=len(rows), splits=partitions, changedSplit=moved,
                missing=missing, matrix=matrix.tolist(), thresholdMatrix=shown.tolist(),
                balanced=balanced, saved=saved, sources=[[s,l,n] for (s,l),n in sorted(source_map.items())])

print(json.dumps(dict(version=dictionary['version'], dictionaryHash=sha(Path('dictionary.json')),
                      entries=counts, labels=labels, models=[
    evaluate('', 'manifest.csv'), evaluate('attached-480','attached-480-manifest.csv')
]),indent=2))
