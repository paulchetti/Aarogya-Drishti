"""Prepare the previously frozen OralTriD split for multi-task experiments."""
from tri_transfer import full_data,ROOT
import numpy as np
import torch,json
if __name__=='__main__':
    torch.set_num_threads(3)
    x,y,paths,train,valid,test=full_data()
    prior=json.loads((ROOT/'ml/artifacts/tri-transfer/split.json').read_text())
    for name,idx in zip(('train','valid','test'),(train,valid,test)):
        assert [paths[i] for i in idx]==prior[name]
    np.savez(ROOT/'data/oral-screening/processed/tri-128.npz',x=x.numpy(),y=y.numpy().astype('uint8'),
             paths=paths,train=train,valid=valid,test=test)
