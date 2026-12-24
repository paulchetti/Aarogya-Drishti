"""Fixed participant split. CODE is accessed only after locking the classifier."""
import json
import io
import zipfile
from PIL import Image, ImageOps
from hashlib import sha256
from pathlib import Path
import numpy as np
import onnx
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import confusion_matrix, balanced_accuracy_score
from sklearn.model_selection import train_test_split
from vision_cohort import MODELS, OUT, backbone, session, SMART, smart_rows, prepare
from code_cohort import iter_code

def digest(s):
    return sha256(s.encode()).hexdigest()

def collisions(a,b,internal=False):
    # Exclude both sides of suspect cross-person pairs within development data.
    bad=set()
    refs=[int(h) for h in b['dhash'][:,0]]
    for i,(h,m) in enumerate(a['dhash'].tolist()):
        for j,r in enumerate(refs):
            if internal and j>=i: break
            if min((h^r).bit_count(),(m^r).bit_count())<=4:
                if internal and a['group'][i]==b['group'][j]: continue
                bad.add(i)
                if internal: bad.add(j)
    return bad

def counts(y,g):
    return dict(images=len(y),groups=len(set(g)),classes=np.bincount(y,minlength=4).tolist(),
                persons=[len(set(g[y==i])) for i in range(4)])

def assess(y,p,g):
    matrix=confusion_matrix(y,p,labels=range(4))
    included=y<3
    return dict(**counts(y,g),matrix=matrix.tolist(),
                balanced=float(balanced_accuracy_score(y[included],p[included]))
                if len(set(y[included]))==3 else None,
                accuracy=float(np.mean(y[included]==p[included])) if included.any() else None)

def export(k,scale,fit,training_hash):
    model=backbone(MODELS[k])
    graph=model.graph
    w=fit.coef_/scale.scale_
    bias=fit.intercept_-w@scale.mean_
    output=graph.output[0]
    graph.initializer.extend([onnx.numpy_helper.from_array(arr.astype('float32'),name)
                              for arr,name in [(w,'studyW'),(bias,'studyB')]])
    graph.node.append(onnx.helper.make_node('Gemm',[output.name,'studyW','studyB'],['study_logits'],transB=1))
    output.name='study_logits'
    output.type.tensor_type.shape.dim[1].dim_value=3
    onnx.checker.check_model(model)
    # Compare ONNX and sklearn on an actual training image, held in memory only.
    with zipfile.ZipFile(SMART) as archive:
        for _,_,member in smart_rows(SMART):
            with Image.open(io.BytesIO(archive.read(member))) as source:
                im=ImageOps.exif_transpose(source).convert('RGB')
            if sha256(im.tobytes()).hexdigest()==training_hash:
                probe=prepare(im)
                break
        else:
            raise ValueError('Training photograph missing from verified archive')
    def infer(graph):
        s=session(graph)
        return s.run(None,{s.get_inputs()[0].name:probe})[0]
    expected=fit.decision_function(scale.transform(infer(backbone(MODELS[k])).astype(float)))
    np.testing.assert_allclose(infer(model),expected,atol=1e-4,rtol=1e-4)
    path=OUT/'research-only.onnx'
    onnx.save(model,path)
    return sha256(path.read_bytes()).hexdigest()

def run():
    a=dict(np.load(OUT/'smart.npz'))
    g,y=a['group'],a['y']
    bad=collisions(a,a,True)
    pool=np.array(sorted(set(g)-set(g[list(bad)])))
    severity=np.array([max(y[g==person]) for person in pool])
    dev,test=train_test_split(pool,test_size=.2,stratify=severity,random_state=42)
    train,val=train_test_split(dev,test_size=.25,stratify=[max(y[g==p]) for p in dev],random_state=43)
    t,v,h=[np.isin(g,s) for s in (train,val,test)]
    assert not ((t&v)|(v&h)|(t&h)).any()
    assert not set(a['sha'][h]) & set(a['sha'][t|v])
    best=-1
    for k,cols in enumerate([slice(0,576),slice(576,None)]):
        x=a['x'][:,cols].astype(float)
        scale=StandardScaler().fit(x[t])
        for c in (.0001,.001,.01):
            fit=LogisticRegression(C=c,class_weight='balanced',max_iter=1500).fit(scale.transform(x[t]),y[t])
            score=balanced_accuracy_score(y[v],fit.predict(scale.transform(x[v])))
            if score>best:
                best=score
                chosen=k,cols,scale,fit
    k,cols,scale,fit=chosen
    lock=export(k,scale,fit,a['sha'][t][0])
    def evaluate(data,mask):
        pred=fit.predict(scale.transform(data['x'][mask,cols].astype(float)))
        return assess(data['y'][mask],pred,data['group'][mask])
    report=dict(model=['MobileNetV3 Small','EfficientNet B0'][k],sha256=lock,C=fit.C,
                train=counts(y[t],g[t]),validation=evaluate(a,v),test=evaluate(a,h),
                removed=int((~(t|v|h)).sum()))
    print(report)
    b=dict(np.load(OUT/'code.npz'))
    lookup={digest('code:'+p):digest('smart:'+str(int(p[5:]))) for p,_,_ in
            iter_code(Path('/raw/public-v2/code-v1.zip'))}
    overlap=np.array([lookup[p] in set(pool) for p in b['group']])
    exclude=collisions(b,a)|collisions(b,b,True)
    keep=~overlap
    keep[list(exclude)]=False
    keep &= ~np.isin(b['sha'],a['sha'])
    report.update(codeExcluded=int(sum(~keep)),codeOverlap=int(sum(overlap)),
                  code=evaluate(b,keep) if keep.any() else None)
    print(report['code'])
    (OUT/'report.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')

if __name__=='__main__':
    run()
