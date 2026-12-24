"""Offline feature extraction. No images, paths or participant codes in reports."""
from collections import Counter, defaultdict
from pathlib import Path
from hashlib import sha256, file_digest
import io, json, re, sys, zipfile
import numpy as np
import onnx
import onnxruntime as ort
from openpyxl import load_workbook
from PIL import Image, ImageOps

OUT = Path('/out')
SMART = Path('/raw/public-v2/smart.zip')
MODELS = ['mendeley-v2-research/binary-research.onnx', 'bmi-study/efficient.onnx']
LABELS = ['Normal', 'Variation from normal', 'OPMD', 'Oral cancer']

def key(name):
    # Allow separator variants but never fuzzy-match or drop numeric suffixes.
    return re.sub('[^A-Z0-9]', '', Path(name.strip()).stem.upper())

def smart_rows(path):
    with path.open('rb') as f:
        if file_digest(f,'md5').hexdigest() != '27db67d29be86f4f18ec155b4f0159fe':
            raise ValueError('SMART-OM v1 checksum mismatch')
    with zipfile.ZipFile(path) as z:
        workbook, = [n for n in z.namelist() if '/Descriptors/01.' in n and n.endswith('.xlsx')]
        book = load_workbook(io.BytesIO(z.read(workbook)), read_only=True, data_only=True)
        assert book.sheetnames == LABELS
        labels=defaultdict(list)
        for i,sheet in enumerate(book):
            for row in sheet.iter_rows(min_row=2,values_only=True):
                if len(row)>1 and row[1] is not None:
                    labels[key(str(row[1]))].append(i)
        names=[n for n in z.namelist() if '/01. Unannotated/' in n and Path(n).suffix.lower() in ('.jpg','.jpeg','.png')]
        assert len(names)==2469
        counts=Counter(key(n) for n in names)
        exclusions=Counter()
        for name in sorted(names):
            k=key(name)
            match=re.match(r'^SMITA(\d+)(?=[_-])',Path(name).stem.upper())
            if not match:
                exclusions['unresolved_code']+=1
            elif counts[k]!=1 or len(labels[k])!=1:
                exclusions['ambiguous_or_unmatched']+=1
            elif labels[k][0]==3:
                exclusions['cancer_outside_task']+=1
            else:
                yield str(int(match[1])), labels[k][0], name
        print('SMART exclusions',dict(exclusions))

def backbone(file):
    graph=onnx.load('/ml/artifacts/'+file)
    last=graph.graph.node[-1]
    assert last.op_type=='Gemm' and graph.graph.node[-2].op_type=='Flatten'
    width=next(w.dims[1] for w in graph.graph.initializer if w.name==last.input[1])
    remove=set(last.input[1:])
    graph.graph.output[0].name=last.input[0]
    graph.graph.output[0].type.tensor_type.shape.dim[1].dim_value=width
    graph.graph.node.pop()
    for weight in list(graph.graph.initializer):
        if weight.name in remove: graph.graph.initializer.remove(weight)
    onnx.checker.check_model(graph)
    return graph

def session(model):
    opts=ort.SessionOptions()
    opts.intra_op_num_threads=2
    return ort.InferenceSession(model.SerializeToString(),sess_options=opts,providers=['CPUExecutionProvider'])

def prepare(im):
    rgb=np.asarray(im.resize((224,224),Image.Resampling.BILINEAR))/255.
    return ((rgb-[.485,.456,.406])/[.229,.224,.225]).transpose(2,0,1)[None].astype('float32')

def fingerprint(im):
    a=np.asarray(im.convert('L').resize((9,8)))
    return int.from_bytes(np.packbits(a[:,1:]>a[:,:-1]).tobytes(),'big')

def extract(path,rows,tag):
    sessions=[session(backbone(f)) for f in MODELS]
    features=[]; groups=[]; labels=[]; hashes=[]; dimensions=[]; digests=[]
    with zipfile.ZipFile(path) as z:
        for group,label,member in rows:
            with Image.open(io.BytesIO(z.read(member))) as source:
                im=ImageOps.exif_transpose(source).convert('RGB')
            x=prepare(im)
            features.append(np.concatenate([s.run(None,{s.get_inputs()[0].name:x})[0][0] for s in sessions]))
            hashes.append([fingerprint(im),fingerprint(ImageOps.mirror(im))])
            digests.append(sha256(im.tobytes()).hexdigest())
            dimensions.append(im.size)
            groups.append(sha256((tag+':'+group).encode()).hexdigest())
            labels.append(label)
            if len(labels)%500==0: print(tag,len(labels))
    assert features and np.isfinite(features).all()
    print(tag,'images',Counter(labels),'coded groups',len(set(groups)),'per class',
          [len(set(g for g,y in zip(groups,labels) if y==i)) for i in range(4)])
    np.savez(OUT/(tag+'.npz'),x=np.stack(features),group=groups,y=labels,
             dhash=np.asarray(hashes,dtype=np.uint64),sha=digests,size=dimensions)

if __name__=='__main__':
    if sys.argv[1]=='smart':
        extract(SMART,smart_rows(SMART),'smart')
    elif sys.argv[1]=='code':
        from code_cohort import iter_code
        path=Path(sys.argv[2])
        extract(path,iter_code(path),'code')
