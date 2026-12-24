"""Hospital-only descriptive accounting for paired OPMD calls, no network."""
import csv
import json
import re
from collections import Counter
from pathlib import Path

def rate(a,b):
    return a/b if b else None

def summarize(rows,lock):
    if not re.fullmatch('[a-f0-9]{64}',lock):
        raise ValueError('Missing model hash')
    seen=set()
    sites=set()
    tables={view:Counter() for view in ('full','crop')}
    pairs=Counter()
    outcomes=Counter()
    for r in rows:
        if r['model_sha256']!=lock or r['partition']!='external':
            raise ValueError('Model or cohort mismatch')
        if any(not re.fullmatch('[a-f0-9]{32}',r[k]) for k in ('site','patient')):
            raise ValueError('Expected opaque study tokens')
        if r['patient'] in seen:
            raise ValueError('Repeated participant')
        seen.add(r['patient'])
        sites.add(r['site'])
        ref=r['reference']
        if ref not in ('opmd','normal','variation','cancer','unresolved','other'):
            raise ValueError('Invalid reference category')
        outcomes[ref]+=1
        truth='opmd' if ref=='opmd' else 'negative' if ref in ('normal','variation') else None
        for view,table in tables.items():
            if r[view] not in ('opmd','negative','unresolved'):
                raise ValueError('Invalid prediction')
            if truth:
                table[truth,r[view]]+=1
        if truth:
            pairs[truth,r['full'],r['crop']]+=1
    if len(sites)!=1:
        raise ValueError('Provide one nonempty site per run')
    report=dict(model=lock,enrolled=len(seen),reference=dict(outcomes),pairedCounts={
        '/'.join(k):v for k,v in pairs.items()})
    for view,t in tables.items():
        tp,fn=t['opmd','opmd'],t['opmd','negative']
        tn,fp=t['negative','negative'],t['negative','opmd']
        report[view]=dict(tp=tp,fn=fn,tn=tn,fp=fp,
            unresolvedPositive=t['opmd','unresolved'],unresolvedNegative=t['negative','unresolved'],
            coverage=rate(tp+fn+tn+fp,sum(t.values())),sensitivity=rate(tp,tp+fn),
            specificity=rate(tn,tn+fp),ppv=rate(tp,tp+fp),npv=rate(tn,tn+fn),
            conservativeSensitivity=rate(tp,outcomes['opmd']))
    return report

if __name__=='__main__':
    import sys
    try:
        with Path('/study/paired.csv').open(encoding='utf-8-sig',newline='') as f:
            reader=csv.DictReader(f)
            if reader.fieldnames!='site patient partition model_sha256 reference full crop'.split():
                raise ValueError('Unexpected columns')
            print(json.dumps(summarize(reader,sys.argv[1]),indent=2))
    except Exception:
        sys.exit('Blocked. Check the cohort, columns, tokens and model lock.')
