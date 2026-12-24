"""Paired development study using only cached original SMART-OM photo features."""
import json
import numpy as np
from sklearn.model_selection import StratifiedKFold, train_test_split
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC
from train_grouped import collisions, assess, digest, OUT
from vision_cohort import SMART, smart_rows

def run():
    a=dict(np.load(OUT/'smart.npz'))
    g,y=a['group'],a['y']
    # Recheck the archive checksum and ordered labels against the source workbook.
    source=[(digest('smart:'+p),label) for p,label,_ in smart_rows(SMART)]
    if source!=list(zip(g,y)):
        raise ValueError('Feature cache does not match source groups and annotations')
    pool=np.array(sorted(set(g)-set(g[list(collisions(a,a,True))])))
    severity=lambda people: [max(y[g==p]) for p in people]
    dev,held=train_test_split(pool,test_size=.2,stratify=severity(pool),random_state=42)
    use=np.isin(g,dev)
    g,y,x=g[use],y[use],a['x'][use].astype(float)
    assert not set(g).intersection(held)
    reference=json.loads((OUT/'report.json').read_text())
    assert len(y)==sum(reference[k]['images'] for k in ('train','validation'))
    preds={name:np.full(len(y),-1) for name in ('MobileNet linear','Two-backbone linear ensemble','Combined RBF SVM')}
    folds=[]
    for train,test in StratifiedKFold(5,shuffle=True,random_state=17).split(dev,severity(dev)):
        t,h=np.isin(g,dev[train]),np.isin(g,dev[test])
        assert not set(g[t]) & set(g[h]) and set(y[h])=={0,1,2}
        z=StandardScaler().fit(x[t]).transform(x)
        scores=[]
        for part in (z[:,:576],z[:,576:]):
            head=LogisticRegression(C=.0001,class_weight='balanced',max_iter=1500)
            scores.append(head.fit(part[t],y[t]).decision_function(part[h]))
        preds['MobileNet linear'][h]=scores[0].argmax(1)
        preds['Two-backbone linear ensemble'][h]=sum(scores).argmax(1)
        svm=SVC(class_weight='balanced',C=1,kernel='rbf')
        preds['Combined RBF SVM'][h]=svm.fit(z[t],y[t]).predict(z[h])
        folds.append({name:assess(y[h],p[h],g[h])['balanced'] for name,p in preds.items()})
    assert all((p>=0).all() for p in preds.values())
    result=dict(folds=folds,results={name:assess(y,p,g) for name,p in preds.items()})
    print([(name,v['balanced'],v['matrix']) for name,v in result['results'].items()])
    (OUT/'development.json').write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')

if __name__=='__main__':
    run()
