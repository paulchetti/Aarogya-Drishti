"""Choose a gate cutoff on validation photos only. Evaluate the actual display policy."""
import json
import numpy as np
import onnxruntime as ort
from PIL import Image
from train_public_mask import TFM
from field_sources import CACHE,ROOT

out=ROOT/'ml/artifacts/field-multi'
opts=ort.SessionOptions()
opts.intra_op_num_threads=2
engine=ort.InferenceSession(str(out/'field-research.onnx'),opts,providers=['CPUExecutionProvider'])
def probs(image):
    gate,site=engine.run(['oral','site'],{'image':TFM(image).unsqueeze(0).numpy()})
    def softmax(a):
        a=np.exp(a-a.max())
        return a[0]/a.sum()
    return softmax(gate)[1],softmax(site)
data=np.load(CACHE)
x=data['x']
report={}
for split in ['valid','test']:
    ids=np.flatnonzero(data['split']==split)
    y=data['site'][ids]
    g,s=map(np.stack,zip(*(probs(Image.fromarray(x[i])) for i in ids)))
    if split=='valid':
        print('validation',np.percentile(g[y<0],[0,50,100]),np.percentile(g[y>=0],[0,10,50,100]),flush=True)
        cutoff=next((t for t in [.9,.85,.8,.75,.7,.65,.6,.55,.5] if np.mean(g[y>=0]>=t)>=.98 and max(g[y<0])<1-t),.9)
    shown=(g>=cutoff)&(s.max(1)>=.8)&(y>=0)
    report[split]=dict(oral_count=int((y>=0).sum()),hand_count=int((y<0).sum()),oral_accepted=int((g[y>=0]>=cutoff).sum()),
                       hand_accepted=int((g[y<0]>=cutoff).sum()),view_displayed=int(shown.sum()),
                       view_correct=int((s[shown].argmax(1)==y[shown]).sum()))
report['cutoff']=cutoff
print(report)
for file in sorted((ROOT/'public/samples').glob('*.jpg')):
    g,s=probs(Image.open(file).convert('RGB'))
    print(file.name,g,s.argmax(),s.max())
(out/'display.json').write_text(json.dumps(report,indent=2))
