"""Local image-level research only. Never used to build the clinical candidate."""
import csv
import json
from collections import Counter
from pathlib import Path
import numpy as np
import onnxruntime as ort
import torch
from torch import nn
from torchvision import models
from PIL import Image, ImageOps
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import balanced_accuracy_score, classification_report, confusion_matrix
from audit import audit, CLASSES
from prepare_attached_dataset import find, union
from prepare_dataset import label_for_folder, sha256

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / 'ml/artifacts'
OUT = ART / 'photo-pilot'
MODELS = {'MobileNetV3Small': (models.mobilenet_v3_small, 'mobilenet_v3_small-047dcff4.pth'),
          'EfficientNetB0': (models.efficientnet_b0, 'efficientnet_b0.pth')}


def prepare():
    with (ROOT/'data/oral-screening/processed/manifest.csv').open(encoding='utf-8-sig') as f:
        rows = list(csv.DictReader(f))
    for row in rows:
        row['image_path'] = str(ROOT / row['image_path'].replace(chr(92), '/'))
    _, issues = audit(rows)
    print('Candidate audit:', dict(issues))
    if set(issues) - {'Missing patient code', 'Missing independent approval for training'}:
        raise ValueError('Unexpected audit issue')
    labels = {}
    for path in (ROOT/'Oral Cancer Photos').rglob('*.jpeg'):
        labels.setdefault(sha256(path), set()).add(label_for_folder(path.relative_to(ROOT/'Oral Cancer Photos').parts[0]))
    if set(labels) != {r['sha256'] for r in rows}:
        raise ValueError('Dataset changed')
    hashes, images = [], []
    for row in rows:
        with Image.open(row['image_path']) as src:
            # Only pixels reach the training tensors. Do not persist EXIF or paths.
            im = ImageOps.exif_transpose(src).convert('RGB')
            gray = np.asarray(im.convert('L').resize((9,8)))
            hashes.append(int.from_bytes(np.packbits(gray[:,1:] > gray[:,:-1]).tobytes(),'big'))
            image = np.asarray(im.resize((224,224), Image.Resampling.BILINEAR))
            images.append(image)
            row['poor'] = min(im.size) < 128 or image.std() < 8
    parent = list(range(len(rows)))
    for i,h in enumerate(hashes):
        for j in range(i):
            if (h ^ hashes[j]).bit_count() <= 3:
                union(parent,i,j)
    groups = {}
    for i in range(len(rows)):
        groups.setdefault(find(parent,i), []).append(i)
    keep, excluded = [], Counter()
    for group in groups.values():
        categories = set().union(*(labels[rows[i]['sha256']] for i in group))
        if len(categories) != 1 or 'INDETERMINATE' in categories:
            excluded['ambiguous_or_conflicting'] += len(group)
            continue
        good = [i for i in group if not rows[i]['poor']]
        excluded['size_or_variance'] += len(group)-len(good)
        if good:
            # Preserve holdout priority if a group spans different splits.
            keep.append(min(good,key=lambda i: ['test','valid','train'].index(rows[i]['split'])))
            excluded['near_duplicates'] += len(good)-1
    splits = np.array([rows[i]['split'] for i in keep])
    y = np.array([CLASSES.index(rows[i]['label']) for i in keep])
    counts = {s:np.bincount(y[splits==s],minlength=4).tolist() for s in ('train','valid','test')}
    print('Counts:',counts,'Excluded:',dict(excluded))
    assert all(min(c)>0 for c in counts.values())
    x = torch.from_numpy(np.stack([images[i] for i in keep])).permute(0,3,1,2).float()/255
    x = (x-torch.tensor([.485,.456,.406])[None,:,None,None])/torch.tensor([.229,.224,.225])[None,:,None,None]
    return x,y,splits,dict(counts=counts,excluded=dict(excluded),candidate_audit=dict(issues))


def fit(name,x,y,splits):
    build, weights = MODELS[name]
    net = build(weights=None)
    net.load_state_dict(torch.load(ART/weights,map_location='cpu',weights_only=True))
    encoder = nn.Sequential(net.features,net.avgpool,nn.Flatten()).eval()
    train,valid = splits=='train',splits=='valid'
    with torch.no_grad():
        def encode(batch):
            return torch.cat([encoder(chunk) for chunk in batch.split(16)]).numpy()
        features = encode(x)
        augmented = np.vstack([features[train],encode(x[train].flip(3))])
    scaler = StandardScaler().fit(augmented)
    z = scaler.transform(augmented)
    best = None
    for c in (.0001,.001,.01,.1,1.):
        clf = LogisticRegression(C=c,class_weight='balanced',max_iter=1000)
        clf.fit(z,np.tile(y[train],2))
        score = balanced_accuracy_score(y[valid],clf.predict(scaler.transform(features[valid])))
        if best is None or score > best[0]:
            best = score,c,clf
    score,c,clf = best
    print(name,'validation',score,'C',c)
    w = clf.coef_/scaler.scale_
    head = nn.Linear(w.shape[1],4)
    with torch.no_grad():
        head.weight.copy_(torch.from_numpy(w))
        head.bias.copy_(torch.from_numpy(clf.intercept_-w@scaler.mean_))
    return nn.Sequential(encoder,head).eval(),dict(validation_balanced_accuracy=score,C=c)


def main():
    torch.set_num_threads(4)
    torch.manual_seed(42)
    OUT.mkdir(exist_ok=True)
    x,y,splits,report = prepare()
    fitted = {name:fit(name,x,y,splits) for name in MODELS}
    winner = max(fitted,key=lambda n:fitted[n][1]['validation_balanced_accuracy'])
    report.update(selected=winner,classes=CLASSES,models={},scope='Image-level research only. No patient-level validation.')
    test = x[splits=='test']
    truth = y[splits=='test']
    for name,(model,stats) in fitted.items():
        with torch.no_grad():
            logits = torch.cat([model(t) for t in test.split(16)]).numpy()
        pred = logits.argmax(1)
        stats.update(test_balanced_accuracy=balanced_accuracy_score(truth,pred),
                     confusion=confusion_matrix(truth,pred).tolist(),
                     report=classification_report(truth,pred,target_names=CLASSES,output_dict=True,zero_division=0))
        print(name,stats['test_balanced_accuracy'],stats['confusion'])
        report['models'][name] = stats
        if name == winner:
            path = OUT/'research-only.onnx'
            torch.onnx.export(model,torch.zeros(1,3,224,224),path,input_names=['image'],output_names=['logits'],opset_version=17)
            session = ort.InferenceSession(str(path),providers=['CPUExecutionProvider'])
            out = np.vstack([session.run(None,{'image':v[None].numpy()})[0] for v in test])
            np.testing.assert_allclose(out,logits,rtol=1e-3,atol=1e-3)
            np.testing.assert_array_equal(out.argmax(1),pred)
            report['onnx_max_error'] = float(np.abs(out-logits).max())
    (OUT/'metrics.json').write_text(json.dumps(report,indent=2))
    print('Verified ONNX:',winner,report['onnx_max_error'])


if __name__ == '__main__':
    main()
