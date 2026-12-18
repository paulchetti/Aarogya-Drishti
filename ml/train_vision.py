"""Train research-only gate or mask/site/feature models. No automatic promotion."""
import argparse
import csv
import hashlib
import json
import math
from pathlib import Path

import torch
from torch import nn
from torch.utils.data import DataLoader, Dataset
from torchvision import transforms
from PIL import Image, ImageOps, ImageDraw

from audit import audit

ROOT = Path(__file__).resolve().parents[1]
SITES = [s['id'] for s in json.loads((ROOT/'aarogya-drishti-ai/oncology_dictionary.json').read_text(encoding='utf8'))['sub_sites']]
FEATURES = ['White area','Red area','Ulceration','Raised tissue','Irregular surface','Visible bleeding']
TFM = transforms.Compose([transforms.Resize((128,128)),transforms.ToTensor(),
                          transforms.Normalize([.485,.456,.406],[.229,.224,.225])])


def block(a,b):
    return nn.Sequential(nn.Conv2d(a,b,3,padding=1),nn.BatchNorm2d(b),nn.ReLU(),
                         nn.Conv2d(b,b,3,padding=1),nn.BatchNorm2d(b),nn.ReLU())


class Vision(nn.Module):
    def __init__(self, gate):
        super().__init__()
        self.gate = gate
        self.first, self.mid, self.last = block(3,12),block(12,24),block(24,48)
        self.pool = nn.MaxPool2d(2)
        if gate:
            self.verifier = nn.Linear(48,2)
        else:
            self.up = nn.Upsample(scale_factor=2,mode='nearest')
            self.decode = block(72,24)
            self.mask = nn.Sequential(block(36,12),nn.Conv2d(12,1,1))
            self.site = nn.Linear(48,len(SITES))
            self.features = nn.Linear(48,len(FEATURES))

    def forward(self,image):
        x = self.first(image)
        y = self.mid(self.pool(x))
        z = self.last(self.pool(y))
        context = z.mean((2,3))
        if self.gate:
            return self.verifier(context)
        decoded = self.decode(torch.cat((self.up(z),y),1))
        mask = self.mask(torch.cat((self.up(decoded),x),1))
        weights = nn.functional.avg_pool2d(mask.sigmoid(),4)
        region = (z*weights).sum((2,3))/weights.sum((2,3)).clamp_min(1e-6)
        return mask,self.site(context),self.features(region)


def validate(rows,gate):
    active = [r for r in rows if r['split']!='excluded']
    if not gate:
        _,issues = audit(active)
        if issues:
            raise ValueError(dict(issues))
    patients, hashes = {}, set()
    for row in active:
        pid=row['patient_id'].strip().casefold()
        split=row['split']
        if pid in ('','unknown','n/a','na','none','null','nan') or row['approved']!='yes' or split not in ('train','valid','test'):
            raise ValueError('Unapproved or incomplete record')
        if patients.setdefault(pid,split)!=split:
            raise ValueError('Patient crosses splits')
        path=Path(row['image_path'].replace(chr(92),'/'))
        row['image_path']=str(path)
        key=hashlib.sha256(path.read_bytes()).hexdigest()
        if key in hashes or key!=row['sha256']:
            raise ValueError('Duplicate or mismatched image')
        hashes.add(key)
        if gate:
            if row['oral'] not in ('0','1'):
                raise ValueError('Expected explicit non-oral or oral label')
        else:
            if row.get('oral')!='1' or row['site'] not in SITES or any(row['feature'+str(i)] not in ('0','1') for i in range(len(FEATURES))):
                raise ValueError('Missing site or feature labels')
            pts=json.loads(row['outline'])
            if not isinstance(pts,list) or len(pts)>256 or any(not all(isinstance(p[k],(int,float)) and 0<=p[k]<=1 for k in ('x','y')) for p in pts):
                raise ValueError('Invalid polygon')
            if (row['label']=='NORMAL' and pts) or (row['label']!='NORMAL' and len(pts)<3):
                raise ValueError('Expected empty normal mask or reviewed lesion outline')
    for split in ('train','valid','test'):
        part=[r for r in active if r['split']==split]
        for field in (['oral'] if gate else ['feature'+str(i) for i in range(len(FEATURES))]):
            if {r[field] for r in part}!={'0','1'}:
                raise ValueError(f'Missing positive or negative examples for {field} in {split}')
        if not gate and {r['site'] for r in part}!=set(SITES):
            raise ValueError('Missing site in '+split)
    return active


class Images(Dataset):
    def __init__(self,rows,gate):
        self.rows,self.gate=rows,gate

    def __len__(self):
        return len(self.rows)

    def __getitem__(self,index):
        row=self.rows[index]
        with Image.open(row['image_path']) as raw:
            image=TFM(ImageOps.exif_transpose(raw).convert('RGB'))
        if self.gate:
            return image,int(row['oral'])
        mask=Image.new('L',(128,128))
        points=json.loads(row['outline'])
        if points:
            ImageDraw.Draw(mask).polygon([(round(127*p['x']),round(127*p['y'])) for p in points],fill=255)
            if not 0<mask.histogram()[255]<128*128:
                raise ValueError('Unusable mask')
        traits=torch.tensor([float(row['feature'+str(i)]) for i in range(len(FEATURES))])
        return image,transforms.ToTensor()(mask),SITES.index(row['site']),traits


def objective(model,batch):
    image,*target=batch
    out=model(image)
    if model.gate:
        return nn.functional.cross_entropy(out,target[0])
    mask,site,traits=out
    truth,location,features=target
    bce=nn.functional.binary_cross_entropy_with_logits
    prob=mask.sigmoid()
    dice=(2*(prob*truth).sum()+1)/(prob.sum()+truth.sum()+1)
    return bce(mask,truth)+1-dice+nn.functional.cross_entropy(site,location)+bce(traits,features)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('stage',choices=['gate','mapper'])
    parser.add_argument('manifest')
    parser.add_argument('--epochs',type=int,default=12)
    parser.add_argument('--output',type=Path,default=ROOT/'ml/artifacts/candidates')
    args=parser.parse_args()
    if args.epochs<1:
        parser.error('Positive epoch count required')
    gate=args.stage=='gate'
    with open(args.manifest,encoding='utf-8-sig',newline='') as file:
        rows=validate(list(csv.DictReader(file)),gate)
    torch.manual_seed(42)
    device='cuda' if torch.cuda.is_available() else 'cpu'
    model=Vision(gate).to(device)
    optimizer=torch.optim.AdamW(model.parameters(),lr=.001)
    loaders={s:DataLoader(Images([r for r in rows if r['split']==s],gate),batch_size=8,shuffle=s=='train')
             for s in ('train','valid')}
    best=math.inf
    state=None
    for epoch in range(args.epochs):
        for split,loader in loaders.items():
            train=split=='train'
            model.train(train)
            total=0
            with torch.set_grad_enabled(train):
                for batch in loader:
                    loss=objective(model,[item.to(device) for item in batch])
                    if train:
                        optimizer.zero_grad()
                        loss.backward()
                        optimizer.step()
                    total+=loss.item()*len(batch[0])
            score=total/len(loader.dataset)
            print(epoch,split,score)
            if not train and score<best:
                best=score
                state={k:v.detach().cpu().clone() for k,v in model.state_dict().items()}
    if state is None:
        raise ValueError('No finite validation loss')
    model.load_state_dict(state)
    args.output.mkdir(parents=True,exist_ok=True)
    torch.onnx.export(model.cpu().eval(),torch.zeros(1,3,128,128),args.output/(args.stage+'.onnx'),
                      input_names=['image'],output_names=['logits'] if gate else ['mask','site','features'],opset_version=17)
    print('Research candidate only. Held-out test cohort untouched.')


if __name__=='__main__':
    main()
