'''Run locally on a preverified, de-identified oral photo for research only.'''
import sys,json
from pathlib import Path
import numpy as np
from PIL import Image,ImageOps
from oral_photo_research import prepare,embed,torch,net,transform

root=Path(__file__).parent/'artifacts'/'dictionary-pilot'

def predict(task,x,folder=root):
    with np.load(folder/(task+'.npz')) as m:
        scores=x @ m['weights'].T + m['bias']
        indices=(scores[:,0]>0).astype(int) if scores.shape[1]==1 else scores.argmax(axis=1)
        return m['classes'][indices].tolist()

@torch.inference_mode()
def report(path):
    expanded=root.parent/'dictionary-expanded'
    folder=expanded if (expanded/'approved_for_research.flag').is_file() else root
    features=embed([prepare(path)])
    with Image.open(path) as im:
        im.draft('RGB',(300,300))
        rgb=ImageOps.exif_transpose(im).convert('RGB').resize((256,256))
        fmap=net.features(transform(rgb)[None])[0]
        tiles=torch.nn.functional.normalize(fmap.flatten(1).T).numpy()
    grid=np.asarray(predict('location',tiles,folder)).reshape(8,8)
    return dict(version=folder.name,research_only=True,clinical_decision=None,
        limitations='Assumes an oral photo. Grid trained on marked examples only. Folder similarity cannot establish disease or exclude cancer.',
        site_candidate=predict('site',features,folder)[0],
        quality_annotation_predictions={k:predict(k,features,folder)[0] for k in ['shadow','out of focus']},
        dataset_folder_prediction=predict('folder_class',features,folder)[0],
        experimental_grid_8x8=grid.tolist(),calibrated_confidence=None)

if __name__=='__main__':
    print(json.dumps(report(sys.argv[1]),indent=2))
