"""Exploratory binary transfer learning only. No patient identifiers or clinical test set.
Source: Chandrashekar H S et al. Oral Images Dataset V2, doi:10.17632/mhjyrn35p4.2, CC BY 4.0.
"""
from pathlib import Path
import collections
import hashlib
import io
import json
import zipfile

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import confusion_matrix, balanced_accuracy_score, roc_auc_score
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.preprocessing import StandardScaler
import torch
from torch import nn
from torchvision import models, transforms

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT/'ml/artifacts/mendeley-v2-research'
ARCHIVE = ROOT/'data/oral-screening/raw/public-v2/mendeley.zip'
WEIGHTS = ROOT/'ml/artifacts/mobilenet_v3_small-047dcff4.pth'
CLASSES = ['benign_lesions','malignant_lesions']
PREP = transforms.Compose([transforms.Resize((224,224)),transforms.ToTensor(),
                          transforms.Normalize([.485,.456,.406],[.229,.224,.225])])


def dhash(image):
    a = np.asarray(image.convert('L').resize((9,8)))
    return int.from_bytes(np.packbits(a[:,1:]>a[:,:-1]).tobytes(),'big')


def originals():
    with zipfile.ZipFile(ARCHIVE) as source:
        for name in sorted(source.namelist()):
            parts=name.split('/')
            if len(parts)!=4 or parts[1]!='original_data' or parts[2] not in CLASSES or not parts[3]:
                continue
            with Image.open(io.BytesIO(source.read(name))) as im:
                yield ImageOps.exif_transpose(im).convert('RGB'),CLASSES.index(parts[2])


def main():
    if hashlib.sha256(WEIGHTS.read_bytes()).hexdigest()!='047dcff4addef86ea5bc2eff13c9614dc11f47ab1160d0a71a25e7db994f4e1f':
        raise ValueError('Unexpected pretrained weights')
    torch.set_num_threads(3)
    torch.manual_seed(42)
    net=models.mobilenet_v3_small()
    net.load_state_dict(torch.load(WEIGHTS,map_location='cpu',weights_only=True))
    encoder=nn.Sequential(net.features,net.avgpool,nn.Flatten()).eval()
    labels,keys,hashes,embeddings,batch=[],[],[],[],[]
    def flush():
        if batch:
            with torch.inference_mode():
                embeddings.extend(encoder(torch.stack(batch)).numpy())
            batch.clear()
    for im,label in originals():
        labels.append(label)
        keys.append(hashlib.sha256(im.tobytes()).hexdigest())
        hashes.append((dhash(im),dhash(ImageOps.mirror(im))))
        batch.append(PREP(im))
        if len(batch)==16:
            flush()
    flush()
    if collections.Counter(labels)!={0:165,1:158}:
        raise ValueError('Unexpected source classes')
    groups=np.arange(len(labels))
    for i,(a,b) in enumerate(hashes):
        for j,(c,d) in enumerate(hashes[:i]):
            if keys[i]==keys[j] or min((a^c).bit_count(),(b^c).bit_count())<=6:
                groups[groups==groups[i]]=groups[j]
    y=np.array(labels)
    conflicted={g for g in set(groups) if len(set(y[groups==g]))>1}
    keep=[i for i,k in enumerate(keys) if groups[i] not in conflicted and keys.index(k)==i]
    x,y,groups=np.array(embeddings)[keep],y[keep],groups[keep]
    pred=np.zeros(len(y))
    folds=[]
    def fit(indices):
        scaler=StandardScaler().fit(x[indices])
        head=LogisticRegression(C=.01,class_weight='balanced',max_iter=500)
        head.fit(scaler.transform(x[indices]),y[indices])
        return scaler,head
    for train,valid in StratifiedGroupKFold(n_splits=5,shuffle=True,random_state=42).split(x,y,groups):
        assert not set(groups[train]) & set(groups[valid])
        scale,head=fit(train)
        pred[valid]=head.predict_proba(scale.transform(x[valid]))[:,1]
        folds.append(float(balanced_accuracy_score(y[valid],pred[valid]>=.5)))
    metrics=dict(source='https://doi.org/10.17632/mhjyrn35p4.2',license='CC BY 4.0',
        archive_sha256=hashlib.sha256(ARCHIVE.read_bytes()).hexdigest(),
        credit='Chandrashekar H S, Geetha Kiran A, Murali S, Dinesh M S, Nanditha B R (2021)',
        method='MobileNetV3 Small ImageNet frozen encoder, fitted standardized logistic head. RGB resized to 224 square, ImageNet normalization.',
        limitation='Five-fold image similarity groups, NOT patient-separated. Research only. Final fit uses all retained images.',
        labels=CLASSES,originals=len(labels),retained=len(y),groups=len(set(groups)),
        conflicting_groups=len(conflicted),exact_repeats=len(keys)-len(set(keys)),fold_balanced_accuracy=folds,
        balanced_accuracy=float(balanced_accuracy_score(y,pred>=.5)),auc=float(roc_auc_score(y,pred)),
        confusion_matrix=confusion_matrix(y,pred>=.5).tolist())
    print(metrics,flush=True)
    scale,head=fit(np.arange(len(y)))
    coef=head.coef_[0]/scale.scale_
    bias=head.intercept_[0]-coef@scale.mean_
    layer=nn.Linear(len(coef),2)
    with torch.no_grad():
        layer.weight.zero_()
        layer.bias.zero_()
        layer.weight[1].copy_(torch.from_numpy(coef))
        layer.bias[1]=float(bias)
    model=nn.Sequential(encoder,layer).eval()
    OUT.mkdir(parents=True,exist_ok=True)
    path=OUT/'binary-research.onnx'
    sample=PREP(next(originals())[0]).unsqueeze(0)
    torch.onnx.export(model,sample,path,input_names=['image'],output_names=['logits'],opset_version=17)
    session=ort.InferenceSession(str(path),providers=['CPUExecutionProvider'])
    actual=session.run(None,{'image':sample.numpy()})[0]
    np.testing.assert_allclose(actual,model(sample).detach().numpy(),atol=1e-4,rtol=1e-4)
    metrics['onnx_sha256']=hashlib.sha256(path.read_bytes()).hexdigest()
    (OUT/'metrics.json').write_text(json.dumps(metrics,indent=2),encoding='utf8')
    print('ONNX numerical check passed',path)


if __name__=='__main__':
    main()
