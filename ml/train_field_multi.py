"""Train a research multi-task network using only the targets supplied for each photo."""
import json,hashlib
import numpy as np
import torch
from torch import nn
import torch.nn.functional as F
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import balanced_accuracy_score,confusion_matrix
import onnxruntime as ort
from tri_transfer import ROOT,Encoder,encode,dice
from field_sources import CACHE,SITES

OUT=ROOT/'ml/artifacts/field-multi'
SUBTYPES=['OBU','OLK','OLP']


def pool(levels):
    return torch.cat([t.mean((2,3)) for t in levels],1)


class Dense(nn.Module):
    def __init__(self):
        super().__init__()
        self.project=nn.ModuleList(nn.Sequential(nn.Conv2d(c,24,1),nn.BatchNorm2d(24),nn.ReLU()) for c in (16,24,48,96))
        self.merge=nn.Sequential(nn.Conv2d(96,32,3,padding=1),nn.BatchNorm2d(32),nn.ReLU(),
                                 nn.Dropout2d(.1),nn.Conv2d(32,16,3,padding=1),nn.BatchNorm2d(16),nn.ReLU())
        self.mask=nn.Conv2d(16,1,1)
        self.kind=nn.Linear(16,len(SUBTYPES))
    def forward(self,levels):
        layers=[F.interpolate(proj(t),size=(32,32),mode='bilinear',align_corners=False) for t,proj in zip(levels,self.project)]
        dense=self.merge(torch.cat(layers,1))
        logits=self.mask(dense)
        weights=logits.sigmoid()
        descriptor=(dense*weights).sum((2,3))/weights.sum((2,3)).clamp_min(1e-6)
        return F.interpolate(logits,size=(128,128),mode='bilinear',align_corners=False),self.kind(descriptor)


class Multi(nn.Module):
    def __init__(self,encoder,gate,site,decoder):
        super().__init__()
        self.encoder,self.gate,self.site,self.decoder=encoder,gate,site,decoder
    def forward(self,image):
        levels=self.encoder(image)
        z=pool(levels)
        mask,kind=self.decoder(levels)
        return self.gate(z),self.site(z),mask,kind


def evaluate(y,p):
    return dict(n=len(y),balanced_accuracy=float(balanced_accuracy_score(y,p)),confusion=confusion_matrix(y,p).tolist())


def fit(x,y,split,active):
    train=(split=='train')&active
    valid=(split=='valid')&active
    test=(split=='test')&active
    scale=StandardScaler().fit(x[train])
    z=scale.transform(x)
    best=-1
    for c in [.001,.01,.1,1]:
        clf=LogisticRegression(C=c,max_iter=1000,class_weight='balanced').fit(z[train],y[train])
        score=balanced_accuracy_score(y[valid],clf.predict(z[valid]))
        if score>best:best,head=score,clf
    coef=head.coef_/scale.scale_
    bias=head.intercept_-coef@scale.mean_
    if len(coef)==1:
        coef=np.vstack([np.zeros_like(coef),coef])
        bias=np.r_[0.,bias]
    layer=nn.Linear(x.shape[1],len(coef))
    with torch.no_grad():
        layer.weight.copy_(torch.from_numpy(coef))
        layer.bias.copy_(torch.from_numpy(bias))
    report=dict(train=int(train.sum()),validation=evaluate(y[valid],head.predict(z[valid])),test=evaluate(y[test],head.predict(z[test])))
    return layer,report


def train_dense(encoder):
    data=np.load(CACHE.parent/'tri-128.npz')
    x=torch.from_numpy(data['x'])
    y=torch.from_numpy(data['y']).float()
    kind=torch.tensor([SUBTYPES.index(s[:3]) for s in data['paths']])
    train,valid,test=[data[k] for k in ('train','valid','test')]
    feats=encode(encoder,x)
    flipped=encode(encoder,x.flip(3))
    model=Dense()
    opt=torch.optim.AdamW(model.parameters(),lr=.002)
    best=-1
    def infer(idx):
        batches=[model([t[b] for t in feats]) for b in torch.tensor(idx).split(16)]
        return [torch.cat(v) for v in zip(*batches)]
    for epoch in range(20):
        model.train()
        for idx in torch.tensor(train)[torch.randperm(len(train))].split(16):
            mirror=torch.rand(())<.5
            truth=y[idx].flip(3) if mirror else y[idx]
            mask,sub=model([t[idx] for t in (flipped if mirror else feats)])
            loss=F.binary_cross_entropy_with_logits(mask,truth)+1-dice(mask.sigmoid(),truth).mean()+.15*F.cross_entropy(sub,kind[idx])
            opt.zero_grad()
            loss.backward()
            opt.step()
        model.eval()
        with torch.no_grad():
            pred,_=infer(valid)
            score,threshold=max((dice(pred.sigmoid()>t,y[valid]).mean().item(),t) for t in [.2,.3,.4,.5,.6])
        if score>best:
            best,cutoff,checkpoint=score,threshold,{k:v.clone() for k,v in model.state_dict().items()}
        print('mask validation',epoch+1,round(score,4),flush=True)
    model.load_state_dict(checkpoint)
    with torch.no_grad():
        mask,sub=infer(test)
        metric=dice(mask.sigmoid()>cutoff,y[test]).mean().item()
    return model,dict(train=len(train),validation=len(valid),test=len(test),validation_dice=best,threshold=cutoff,
                      test_dice=metric,subtypes=SUBTYPES,subtype_test=evaluate(kind[test].numpy(),sub.argmax(1).numpy()))


def main():
    torch.set_num_threads(3)
    torch.manual_seed(51)
    OUT.mkdir(exist_ok=True)
    encoder=Encoder().eval()
    decoder,mask=train_dense(encoder)
    print('mask',mask,flush=True)
    data=np.load(CACHE)
    split,site,src,group=(data[k] for k in ('split','site','src','group'))
    for i in ['train','valid','test']:
        for j in ['train','valid','test']:
            if i!=j:assert not set(group[(split==i)&(site>=0)]) & set(group[(split==j)&(site>=0)])
    stats=[]
    pixels=data['x']
    with torch.no_grad():
        for i in range(0,len(site),24):
            arr=torch.from_numpy(pixels[i:i+24]).float()/255
            sample=((arr-torch.tensor([.485,.456,.406]))/torch.tensor([.229,.224,.225])).permute(0,3,1,2).contiguous()
            stats.append(pool(encoder(sample)).numpy())
    x=np.concatenate(stats)
    gate,gmetrics=fit(x,(site>=0).astype(int),split,np.ones(len(x),bool))
    location,smetrics=fit(x,site,split,site>=0)
    print('gate',gmetrics,'site',smetrics,flush=True)
    model=Multi(encoder,gate,location,decoder).eval()
    path=OUT/'field-research.onnx'
    names=['oral','site','mask','subtype']
    torch.onnx.export(model,sample[:1],path,input_names=['image'],output_names=names,opset_version=17)
    engine=ort.InferenceSession(str(path),providers=['CPUExecutionProvider'])
    for a,b in zip(engine.run(None,{'image':sample[:1].numpy()}),model(sample[:1])):
        np.testing.assert_allclose(a,b.detach().numpy(),rtol=1e-4,atol=1e-4)
    report=dict(oral=['hand','oral'],gate=gmetrics,site_order=SITES,site=smetrics,segmentation=mask,
                sources={s:int(((src==s)&(split!='omit')).sum()) for s in set(src)},
                caveat='Research. Gate negatives are hands only. Subtypes only apply to OralTriD. No malignancy classification.',
                sha256=hashlib.sha256(path.read_bytes()).hexdigest())
    (OUT/'metrics.json').write_text(json.dumps(report,indent=2))
    print('ONNX parity passed')

if __name__=='__main__':
    main()
