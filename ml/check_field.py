"""Check segmentation ensemble and gate behaviour on additional non-hand inputs."""
import json,io,zipfile
from pathlib import Path
from PIL import Image
import torch
import numpy as np
import onnxruntime as ort
from train_public_mask import TFM,dice
from field_sources import CACHE,RAW,ROOT

torch.set_num_threads(2)
opts=ort.SessionOptions()
opts.intra_op_num_threads=2
out=ROOT/'ml/artifacts/field-multi'
multi=ort.InferenceSession(str(out/'field-research.onnx'),opts,providers=['CPUExecutionProvider'])
old=ort.InferenceSession(str(out.parent/'tri-transfer/segment.onnx'),opts,providers=['CPUExecutionProvider'])
tri=np.load(CACHE.parent/'tri-128.npz')
x=tri['x']
y=torch.tensor(tri['y']).float()
def score(split,threshold=None):
    ids=tri[split]
    pred=[]
    for i in ids:
        a=x[i:i+1]
        probs=[]
        for net in [old,multi]:
            for flip in [False,True]:
                logits=net.run(['mask'],{'image':np.flip(a,3).copy() if flip else a})[0]
                probs.append(torch.from_numpy(logits).sigmoid().flip(3) if flip else torch.from_numpy(logits).sigmoid())
        pred.append(torch.stack(probs).mean(0))
    p=torch.cat(pred)
    return max((dice(p>t,y[ids]).mean().item(),t) for t in ([threshold] if threshold else [.2,.3,.4,.5,.6]))
valid,t=score('valid')
result={'threshold':t,'validation_dice':valid,'ensemble_test_dice':score('test',t)[0]}
with zipfile.ZipFile(RAW/'raw_negative.zip') as z:
    n=0
    accepted=0
    for f in z.namelist():
        if f.lower().endswith('.jpg'):
            image=TFM(Image.open(io.BytesIO(z.read(f))).convert('RGB')).unsqueeze(0).numpy()
            logits=multi.run(['oral'],{'image':image})[0]
            accepted+=int(torch.tensor(logits).softmax(1)[0,1]>=.9)
            n+=1
result.update(gesture_background_count=n,background_oral_above_90=accepted)
(out/'checks.json').write_text(json.dumps(result,indent=2))
print(result)
