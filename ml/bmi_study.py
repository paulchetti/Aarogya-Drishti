"""Research only. Run without arguments to establish the external baseline first."""
import csv,hashlib,io,json,sys,zipfile
from pathlib import Path
import numpy as np
import torch
import onnxruntime as ort
from PIL import Image,ImageOps
from sklearn.metrics import balanced_accuracy_score,confusion_matrix,roc_auc_score
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from torch import nn
from torchvision import models
from train_public_binary import ROOT,OUT as PREVIOUS,PREP,originals,dhash,WEIGHTS

OUT=ROOT/'ml/artifacts/bmi-study'
ARCHIVE=ROOT/'data/oral-screening/raw/public-v2/bmi.zip'
TEST='Mitford Hospital'
VALID='Reshmi Dental'
def records():
    with zipfile.ZipFile(ARCHIVE) as outer:
        data=outer.read(outer.namelist()[0])
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        for name in sorted(z.namelist()):
            if name.endswith('/'):continue
            _,clinic,label,_=name.split('/')
            assert label in ['Cancer','Non_Cancer']
            with Image.open(io.BytesIO(z.read(name))) as im:
                yield ImageOps.exif_transpose(im).convert('RGB'),int(label=='Cancer'),clinic

def scores(y,p):
    tn,fp,fn,tp=confusion_matrix(y,p>=.5,labels=[0,1]).ravel().tolist()
    return dict(n=len(y),tn=tn,fp=fp,fn=fn,tp=tp,balanced_accuracy=balanced_accuracy_score(y,p>=.5),
                sensitivity=tp/(tp+fn),specificity=tn/(tn+fp),auc=roc_auc_score(y,p))

def metadata():
    rows=[]

    for source in (((im,y,'Mendeley') for im,y in originals()),records()):
        for im,label,site in source:
            rows.append((site,label,dhash(im),dhash(ImageOps.mirror(im)),hashlib.sha256(im.tobytes()).hexdigest()))
    assert len(rows)==1123
    groups=list(range(len(rows)))
    for i,(_,_,a,b,k) in enumerate(rows):
        for j in range(i):
            _,_,c,d,l=rows[j]
            if k==l or min((a^c).bit_count(),(b^c).bit_count())<=6:
                old=groups[i]
                groups=[groups[j] if g==old else g for g in groups]
    keep=np.ones(len(rows),bool)
    for g in set(groups):
        ids=[i for i,val in enumerate(groups) if val==g]
        if len({rows[i][0] for i in ids})>1 or len({rows[i][1] for i in ids})>1:keep[ids]=False
        else:keep[ids[1:]]=False
    return np.array([r[0] for r in rows]),np.array([r[1] for r in rows]),keep

def baseline():
    sites,y,keep=metadata()
    model=PREVIOUS/'binary-research.onnx'
    cfg=ort.SessionOptions()
    cfg.intra_op_num_threads=3
    session=ort.InferenceSession(str(model),cfg,providers=['CPUExecutionProvider'])
    p=np.zeros(len(y))
    for i,(image,_,_) in enumerate(records(),323):
        logits=session.run(None,{'image':PREP(image).unsqueeze(0).numpy()})[0]
        p[i]=torch.tensor(logits).softmax(1)[0,1].item()
    bmi=sites!='Mendeley'
    result={'source':'https://doi.org/10.17632/x4rkbb9zbk.1','archive_sha256':hashlib.sha256(ARCHIVE.read_bytes()).hexdigest(),
            'model_sha256':hashlib.sha256(model.read_bytes()).hexdigest(),'raw':scores(y[bmi],p[bmi]),'removed':int((~keep).sum())}
    for site in ['all_filtered',*sorted(set(sites[bmi]))]:
        idx=keep & (bmi if site=='all_filtered' else sites==site)
        result[site]=scores(y[idx],p[idx])
    OUT.mkdir(exist_ok=True)
    (OUT/'baseline.json').write_text(json.dumps(result,indent=2))
    np.savez(OUT/'cohort.npz',sites=sites,y=y,keep=keep)
    print(result)

if __name__=='__main__' and len(sys.argv)==1:
    torch.set_num_threads(3)
    baseline()

def train(name):
    torch.set_num_threads(3)
    torch.manual_seed(42)
    baseline_info=json.loads((OUT/'baseline.json').read_text())
    assert hashlib.sha256(ARCHIVE.read_bytes()).hexdigest()==baseline_info['archive_sha256']
    cohort=np.load(OUT/'cohort.npz')
    sites,y,keep=(cohort[k] for k in ('sites','y','keep'))
    train_idx=keep & (sites!=VALID) & (sites!=TEST)
    valid=keep & (sites==VALID)
    test=keep & (sites==TEST)
    if name=='mobile':
        net=models.mobilenet_v3_small()
        path=WEIGHTS
    elif name=='efficient':
        net=models.efficientnet_b0()
        path=ROOT/'ml/artifacts/efficientnet_b0.pth'
        assert hashlib.sha256(path.read_bytes()).hexdigest()=='7f5810bc96def8f7552d5b7e68d53c4786f81167d28291b21c0d90e1fca14934'
    else:raise ValueError(name)
    net.load_state_dict(torch.load(path,map_location='cpu',weights_only=True))
    encoder=nn.Sequential(net.features,net.avgpool,nn.Flatten()).eval()
    sizes=[]
    embeddings=[]
    batch=[]
    def flush():
        if batch:
            with torch.inference_mode():
                embeddings.extend(encoder(torch.stack(batch)).numpy())
            batch.clear()
    for source in (originals(),records()):
        for row in source:
            sizes.append(str(sorted(row[0].size)))
            batch.append(PREP(row[0]))
            if len(batch)==16:
                flush()
                if len(embeddings)%160==0:print(name,len(embeddings),flush=True)
    flush()
    x=np.asarray(embeddings)
    if '--stress' in sys.argv:
        from sklearn.model_selection import StratifiedGroupKFold
        is_bmi=keep & (sites!='Mendeley')
        india=keep & (sites=='Mendeley')
        ids=np.flatnonzero(is_bmi)
        sizes=np.asarray(sizes)
        predicted=np.zeros(len(y))
        def infer(a,b):
            scaler=StandardScaler().fit(x[a])
            reg=LogisticRegression(C=.001,class_weight='balanced',max_iter=500)
            reg.fit(scaler.transform(x[a]),y[a])
            predicted[b]=reg.predict_proba(scaler.transform(x[b]))[:,1]
        for a,b in StratifiedGroupKFold(5,shuffle=True,random_state=42).split(x[ids],y[ids],sizes[ids]):
            assert not set(sizes[ids[a]]) & set(sizes[ids[b]])
            infer(ids[a],ids[b])
        infer(is_bmi,india)
        stress=dict(dimension_grouped_cv=scores(y[is_bmi],predicted[is_bmi]),
                    trained_only_on_bangladesh_tested_on_india=scores(y[india],predicted[india]))
        print(stress,flush=True)
        (OUT/(name+'-stress.json')).write_text(json.dumps(stress,indent=2))
        return
    scale=StandardScaler().fit(x[train_idx])
    features=scale.transform(x)
    best=-1
    for reg in [.0001,.001,.01,.1]:
        candidate=LogisticRegression(C=reg,class_weight='balanced',max_iter=500).fit(features[train_idx],y[train_idx])
        val=scores(y[valid],candidate.predict_proba(features[valid])[:,1])
        if val['balanced_accuracy']>best:
            best=val['balanced_accuracy']
            head,validation=candidate,val
    coef=head.coef_[0]/scale.scale_
    bias=head.intercept_[0]-coef@scale.mean_
    layer=nn.Linear(len(coef),2)
    with torch.no_grad():
        layer.weight.zero_()
        layer.bias.zero_()
        layer.weight[1].copy_(torch.from_numpy(coef))
        layer.bias[1]=float(bias)
    model=nn.Sequential(encoder,layer).eval()
    path=OUT/(name+'.onnx')
    sample=PREP(next(records())[0]).unsqueeze(0)
    torch.onnx.export(model,sample,path,input_names=['image'],output_names=['logits'],opset_version=17)
    session=ort.InferenceSession(str(path),providers=['CPUExecutionProvider'])
    actual=session.run(None,{'image':sample.numpy()})[0]
    np.testing.assert_allclose(actual,model(sample).detach().numpy(),atol=1e-4,rtol=1e-4)
    result=dict(backbone=name,pretrained='ImageNet frozen',regularization=head.C,training=int(train_idx.sum()),
        labels=['non_cancer','cancer'],validation=validation,test=scores(y[test],head.predict_proba(features[test])[:,1]),
        sha256=hashlib.sha256(path.read_bytes()).hexdigest())
    (OUT/(name+'.json')).write_text(json.dumps(result,indent=2))
    print(result,flush=True)

if __name__=='__main__' and len(sys.argv)>1:
    for name in [v for v in sys.argv[1:] if v!="--stress"]:
        train(name)
