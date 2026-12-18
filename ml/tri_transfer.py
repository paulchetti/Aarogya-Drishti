"""MobileNetV3-Small feature pyramid segmentation, 128 square RGB. Research only."""
import base64,io,json,hashlib,zipfile,sys
from pathlib import Path
import torch
from torch import nn
import torch.nn.functional as F
import numpy as np
from PIL import Image,ImageDraw,ImageOps
from torchvision import models
from sklearn.model_selection import StratifiedGroupKFold
import onnxruntime as ort
from train_public_binary import WEIGHTS,ROOT,dhash
from train_public_mask import TFM,dice,OUT as PILOT,load as pilot_load
from fetch_oraltri import DEST

def full_data():
    x,y,tags,paths,keys,skip=[],[],[],[],[],[]
    with zipfile.ZipFile(DEST.parent/'OralTriD.zip') as archive:
        for name in sorted(archive.namelist()):
            if not name.endswith('.json') or '/Annotations/' not in name:continue
            item=json.loads(archive.read(name))
            shapes=item['shapes']
            if not shapes or any(s.get('shape_type')!='polygon' or len(s['points'])<3 for s in shapes):
                skip.append(name)
                continue
            if item.get('imageData'):
                buf=base64.b64decode(item['imageData'])
            else:
                buf=archive.read(name.split('Annotations/')[0]+'Images/'+Path(item['imagePath']).name)
            with Image.open(io.BytesIO(buf)) as im:
                image=im.convert('RGB')
            w,h=image.size
            mask=Image.new('L',(128,128))
            if (w,h)!=(item['imageWidth'],item['imageHeight']):
                skip.append(name)
                continue
            for shape in shapes:
                ImageDraw.Draw(mask).polygon([(round(a*127/w),round(b*127/h)) for a,b in shape['points']],fill=1)
            if not 0<mask.histogram()[1]<128*128:
                skip.append(name)
                continue
            x.append(TFM(image))
            y.append(torch.tensor(np.array(mask),dtype=torch.float32).unsqueeze(0))
            tags.append(name.split('/')[1])
            paths.append(Path(name).name)
            keys.append((dhash(image),dhash(ImageOps.mirror(image))))
    groups=np.arange(len(x))
    for i,(a,b) in enumerate(keys):
        for j,(c,d) in enumerate(keys[:i]):
            if min((a^c).bit_count(),(b^c).bit_count())<=6:
                groups[groups==groups[i]]=groups[j]
    prior=json.loads((PILOT/'split.json').read_text())
    previous=set(sum(prior.values(),[]))
    old={groups[i] for i,p in enumerate(paths) if p in previous}
    fresh=np.array([i for i,g in enumerate(groups) if g not in old])
    folds=list(StratifiedGroupKFold(5,shuffle=True,random_state=42).split(fresh,np.array(tags)[fresh],groups[fresh]))
    test,valid=(fresh[folds[i][1]] for i in (0,1))
    train=np.setdiff1d(np.arange(len(x)),np.concatenate([valid,test]))
    assert not set(groups[test]) & set(groups[train])
    assert not set(groups[test]) & set(groups[valid])
    assert len(x)+len(skip)==808
    print('Ready',len(x),'skipped',len(skip),'groups',len(set(groups)),flush=True)
    return torch.stack(x),torch.stack(y),paths,train,valid,test

class Encoder(nn.Module):
    def __init__(self):
        super().__init__()
        net=models.mobilenet_v3_small()
        net.load_state_dict(torch.load(WEIGHTS,map_location='cpu',weights_only=True))
        self.blocks=net.features[:12]

    def forward(self,x):
        levels=[]
        for i,layer in enumerate(self.blocks):
            x=layer(x)
            if i in [1,3,8,11]:levels.append(x)
        return tuple(levels)

class Decoder(nn.Module):
    def __init__(self):
        super().__init__()
        self.project=nn.ModuleList(nn.Sequential(nn.Conv2d(c,16,1),nn.BatchNorm2d(16),nn.ReLU()) for c in (16,24,48,96))
        self.merge=nn.Sequential(nn.Conv2d(64,24,3,padding=1),nn.BatchNorm2d(24),nn.ReLU(),
                                 nn.Dropout2d(.15),nn.Conv2d(24,1,1))
    def forward(self,levels):
        layers=[F.interpolate(proj(feat),size=(32,32),mode='bilinear',align_corners=False) for proj,feat in zip(self.project,levels)]
        return F.interpolate(self.merge(torch.cat(layers,1)),size=(128,128),mode='bilinear',align_corners=False)

def encode(encoder,x):
    with torch.no_grad():
        parts=[encoder(batch) for batch in x.split(16)]
        return [torch.cat(layer) for layer in zip(*parts)]

def main():
    torch.set_num_threads(3)
    torch.manual_seed(42)
    pilot='--pilot' in sys.argv
    out=ROOT/'ml/artifacts'/('tri-transfer-pilot' if pilot else 'tri-transfer')
    if pilot:
        x,y,_,_,names=pilot_load()
        paths=[p.name for p in names]
        splits=json.loads((PILOT/'split.json').read_text())
        train,valid,test=[np.array([paths.index(n) for n in splits[k]]) for k in ('train','valid','test')]
    else:
        x,y,paths,train,valid,test=full_data()
    encoder=Encoder().eval()
    head=Decoder()
    feats=encode(encoder,x)
    flipped=encode(encoder,x.flip(3))
    opt=torch.optim.AdamW(head.parameters(),lr=.002)
    best=-1
    def predict(ids):
        return torch.cat([head([f[idx] for f in feats]) for idx in torch.tensor(ids).split(16)])
    for epoch in range(16):
        head.train()
        for idx in torch.tensor(train)[torch.randperm(len(train))].split(16):
            flip=torch.rand(())<.5
            truth=y[idx].flip(3) if flip else y[idx]
            scores=head([level[idx] for level in (flipped if flip else feats)])
            loss=F.binary_cross_entropy_with_logits(scores,truth)+1-dice(scores.sigmoid(),truth).mean()
            opt.zero_grad()
            loss.backward()
            opt.step()
        head.eval()
        with torch.no_grad():
            prob=predict(valid).sigmoid()
            score,threshold=max((dice(prob>t,y[valid]).mean().item(),t) for t in (.25,.35,.45,.55,.65))
        if score>best:
            best,cutoff,checkpoint=score,threshold,{k:v.clone() for k,v in head.state_dict().items()}
        print(epoch+1,round(score,4),flush=True)
    head.load_state_dict(checkpoint)
    with torch.no_grad():
        measured=dice(predict(test).sigmoid()>cutoff,y[test])
        base=dice((y[train].mean(0,keepdim=True)>.5).expand_as(y[test]),y[test])
    opts=ort.SessionOptions()
    opts.intra_op_num_threads=2
    prior=ort.InferenceSession(str(PILOT/'segment-research.onnx'),opts,providers=['CPUExecutionProvider'])
    old=torch.cat([torch.from_numpy(prior.run(None,{'image':x[i:i+1].numpy()})[0]) for i in test])
    model=nn.Sequential(encoder,head).eval()
    out.mkdir(exist_ok=True)
    path=out/'segment.onnx'
    torch.onnx.export(model,x[:1],path,input_names=['image'],output_names=['mask'],opset_version=17)
    session=ort.InferenceSession(str(path),opts,providers=['CPUExecutionProvider'])
    actual=session.run(None,{'image':x[:1].numpy()})[0]
    np.testing.assert_allclose(actual,model(x[:1]).detach().numpy(),atol=1e-4,rtol=1e-4)
    result=dict(source='https://doi.org/10.5281/zenodo.15702341',train=len(train),valid=len(valid),test=len(test),
        probability_cutoff=cutoff,validation_dice=best,test_dice=measured.mean().item(),prior_model_dice=dice(old>0,y[test]).mean().item(),
        majority_mask_dice=base.mean().item(),excluded=(120 if pilot else 808)-len(x),
        sha256=hashlib.sha256(path.read_bytes()).hexdigest())
    (out/'metrics.json').write_text(json.dumps(result,indent=2))
    (out/'split.json').write_text(json.dumps({k:[paths[i] for i in v] for k,v in [('train',train),('valid',valid),('test',test)]}))
    print(result)

if __name__=='__main__':
    main()
