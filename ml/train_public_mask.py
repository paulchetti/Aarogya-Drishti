"""OralTriD exploratory segmentation. Only the lesion boundary is supervised."""
import base64
import hashlib
import io
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image,ImageDraw
from sklearn.model_selection import StratifiedGroupKFold
import torch
from torch import nn
from train_vision import Vision,TFM
from train_public_binary import dhash

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'ml/artifacts/oraltri-research'


class Segment(Vision):
    def __init__(self):
        super().__init__(False)
        del self.site,self.features

    def forward(self,image):
        x=self.first(image)
        y=self.mid(self.pool(x))
        z=self.last(self.pool(y))
        decoded=self.decode(torch.cat((self.up(z),y),1))
        return self.mask(torch.cat((self.up(decoded),x),1))


def load():
    images,masks,groups,tags,hashes=[],[],[],[],[]
    paths=sorted((ROOT/'data/oral-screening/raw/public-v2/tri').glob('*.json'))
    if len(paths)!=120:
        raise ValueError(f'Expected 120 original annotations, have {len(paths)}')
    retained=[]
    for path in paths:
        row=json.loads(path.read_bytes())
        if not row['shapes'] or any(s['shape_type']!='polygon' or len(s['points'])<3 for s in row['shapes']):
            print('Excluding incomplete boundary',path.name,flush=True)
            continue
        retained.append(path)
        with Image.open(io.BytesIO(base64.b64decode(row['imageData']))) as im:
            image=im.convert('RGB')
        w,h=image.size
        if (w,h)!=(row['imageWidth'],row['imageHeight']):
            raise ValueError(path.name)
        mask=Image.new('L',(128,128))
        for shape in row['shapes']:
            if shape['shape_type']!='polygon' or len(shape['points'])<3:
                raise ValueError(path.name)
            ImageDraw.Draw(mask).polygon([(round(x*127/w),round(y*127/h)) for x,y in shape['points']],fill=1)
        if not 0<mask.histogram()[1]<128*128:
            raise ValueError(path.name)
        images.append(TFM(image))
        masks.append(torch.tensor(np.array(mask),dtype=torch.float32).unsqueeze(0))
        tags.append(path.name[:3])
        key=dhash(image)
        groups.append(len(groups))
        for j,other in enumerate(hashes):
            if (key^other).bit_count()<=6:
                groups=[groups[j] if g==groups[-1] else g for g in groups]
        hashes.append(key)
    return torch.stack(images),torch.stack(masks),np.array(tags),np.array(groups),retained


def dice(pred,target):
    dims=(1,2,3)
    return (2*(pred*target).sum(dims)+1e-6)/(pred.sum(dims)+target.sum(dims)+1e-6)


def main():
    torch.manual_seed(42)
    torch.set_num_threads(3)
    x,y,tags,groups,paths=load()
    folds=list(StratifiedGroupKFold(5,shuffle=True,random_state=42).split(x,tags,groups))
    test,valid=folds[0][1],folds[1][1]
    train=np.concatenate([f[1] for f in folds[2:]])
    assert not set(groups[train]) & set(groups[test])
    model=Segment()
    opt=torch.optim.AdamW(model.parameters(),lr=.002)
    best=-1
    for epoch in range(12):
        model.train()
        for idx in torch.tensor(train)[torch.randperm(len(train))].split(8):
            a,b=x[idx],y[idx]
            if torch.rand(())<.5:
                a,b=a.flip(3),b.flip(3)
            logits=model(a)
            loss=nn.functional.binary_cross_entropy_with_logits(logits,b)+1-dice(logits.sigmoid(),b).mean()
            opt.zero_grad()
            loss.backward()
            opt.step()
        model.eval()
        with torch.no_grad():
            score=dice(model(x[valid])>0,y[valid]).mean().item()
        if score>best:
            best=score
            state={k:v.clone() for k,v in model.state_dict().items()}
        print('epoch',epoch+1,'validation Dice',round(score,4),flush=True)
    model.load_state_dict(state)
    with torch.no_grad():
        measured=dice(model(x[test])>0,y[test])
        baseline=dice((y[train].mean(0,keepdim=True)>.5).expand_as(y[test]),y[test])
    OUT.mkdir(parents=True,exist_ok=True)
    weights=OUT/'segment-research.onnx'
    torch.onnx.export(model,x[:1],weights,input_names=['image'],output_names=['mask'],opset_version=17)
    runtime=ort.InferenceSession(str(weights),providers=['CPUExecutionProvider'])
    actual=runtime.run(None,{'image':x[:1].numpy()})[0]
    np.testing.assert_allclose(actual,model(x[:1]).detach().numpy(),atol=1e-4,rtol=1e-4)
    metrics=dict(source='https://doi.org/10.5281/zenodo.15702341',credit='Cheng, Baowen et al., OralTriD',license='CC BY 4.0',
      scope='40 smallest compressed annotations per folder. Image-level split only. No healthy controls or patient IDs. Research only.',
      preprocessing='Resized RGB 128x128, ImageNet normalization, lesion logit > 0',groups=len(set(groups)),excluded=120-len(paths),
      train=len(train),valid=len(valid),test=len(test),validation_dice=best,held_out_dice=measured.mean().item(),
      training_majority_mask_dice=baseline.mean().item(),onnx_sha256=hashlib.sha256(weights.read_bytes()).hexdigest())
    print(metrics)
    (OUT/'metrics.json').write_text(json.dumps(metrics,indent=2),encoding='utf8')
    (OUT/'split.json').write_text(json.dumps({name:[paths[i].name for i in ids] for name,ids in [('train',train),('valid',valid),('test',test)]}))


if __name__=='__main__':
    main()
