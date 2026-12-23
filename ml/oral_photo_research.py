"""Private offline research pilot. Train with no arguments, or pass a photo to draft a report."""
import csv, hashlib, io, json, os, re, sys, zipfile
from pathlib import Path
from collections import Counter
import numpy as np
from PIL import Image, ImageOps
import torch
from torchvision.models import mobilenet_v3_small
from torchvision import transforms

root = Path(os.environ["LOCALAPPDATA"]) / "OralResearch"
work = root / "photo_pilot_v2"
work.mkdir(exist_ok=True)
torch.set_num_threads(3)
net = mobilenet_v3_small()
net.load_state_dict(torch.load(Path(__file__).parent / "artifacts/mobilenet_v3_small-047dcff4.pth", map_location="cpu", weights_only=True))
net.classifier = torch.nn.Identity()
net.eval()
transform = transforms.Compose([transforms.ToTensor(), transforms.Normalize([.485,.456,.406],[.229,.224,.225])])


def prepare(file):
    with Image.open(file) as img:
        img.draft("RGB",(300,300))
        rgb = ImageOps.exif_transpose(img).convert("RGB")
        return transform(ImageOps.pad(rgb,(224,224),color=(114,114,114)))


@torch.inference_mode()
def embed(batch):
    return torch.nn.functional.normalize(net(torch.stack(batch))).numpy()


def extract():
    archives = {s:zipfile.ZipFile(root/(s+".zip")) for s in ("smart","code")}
    selected = {}
    with open(root/"image_inventory.csv",encoding="utf8") as f:
        inventory = list(csv.DictReader(f))
        owners = {}
        for r in inventory:
            if r["annotation"] == "raw candidate":
                owners.setdefault((r["size"],r["crc32"]),set()).add(
                    (tuple(sorted(set(re.findall(r"SMITA[0-9]{5}",r["archive_path"])))), r["folder_label"][:2]))
        for r in inventory:
            if r["annotation"] != "raw candidate": continue
            copies = owners[r["size"],r["crc32"]]
            if len({label for _,label in copies}) != 1: continue
            if len({pid for ids,_ in copies for pid in ids}) != 1: continue
            name = r["archive_path"]
            ids = set(re.findall(r"SMITA[0-9]{5}(?![0-9])",name))
            if len(ids)!=1: continue
            pid = ids.pop()
            label = int(r["folder_label"][:2])
            # Cap repeated normal views, retaining rare class images.
            group = (pid,label,r["source"])
            if label<=2 and group in selected: continue
            selected.setdefault(group,[]).append(name)
    rows,features,batch,seen = [],[],[],{}
    for (pid,label,src),names in selected.items():
        for name in names:
            raw = archives[src].read(name)
            h = hashlib.sha256(raw).hexdigest()
            if h in seen:
                if seen[h]!=label: raise ValueError("Duplicate has conflicting labels")
                continue
            seen[h]=label
            try:
                batch.append(prepare(io.BytesIO(raw)))
            except (OSError, ValueError):
                print("Skipped unreadable image", h[:12])
                continue
            rows.append((pid,label,src,name,h))
            if len(batch)==24:
                features.append(embed(batch))
                batch=[]
                if len(rows)%240==0: print(len(rows),flush=True)
    if batch: features.append(embed(batch))
    np.savez(work/"features.npz",x=np.vstack(features),rows=np.array(rows))


if __name__=="__main__" and len(sys.argv)==1 and not (work/"features.npz").exists():
    extract()


def train():
    from sklearn.linear_model import LogisticRegression
    from sklearn.model_selection import StratifiedGroupKFold
    from sklearn.metrics import confusion_matrix
    data = np.load(work/"features.npz")
    x, rows = data["x"], data["rows"]
    ids, labels = rows[:,0], rows[:,1].astype(int)
    y = (labels >= 3).astype(int)
    split = StratifiedGroupKFold(5, shuffle=True, random_state=42)
    scores = np.zeros(len(y))
    folds = np.zeros(len(y),dtype=int)
    def fit(indices):
        return LogisticRegression(C=10, class_weight="balanced", max_iter=1000).fit(x[indices],y[indices])
    for fold,(tr,te) in enumerate(split.split(x,y,ids)):
        assert not set(ids[tr]) & set(ids[te])
        scores[te] = fit(tr).decision_function(x[te])
        folds[te] = fold
    pred = scores >= 0
    metrics = dict(images=len(y),groups=len(set(ids)),confusion=confusion_matrix(y,pred).tolist(),
                   per_class={str(i):dict(total=int(sum(labels==i)),flagged=int(pred[labels==i].sum())) for i in range(1,5)})
    print(metrics)
    (work/"metrics.json").write_text(json.dumps(metrics,indent=2))
    np.savez(work/"evaluation.npz",folds=folds,scores=scores)
    clf = fit(np.arange(len(y)))
    np.savez(work/"classifier.npz",weights=clf.coef_[0],bias=clf.intercept_[0])


def draft(photo):
    model = np.load(work/"classifier.npz")
    margin = float(embed([prepare(photo)])[0] @ model["weights"] + model["bias"])
    return {"status":"Unvalidated research draft. Clinician review required.",
            "scope":"For pre-screened oral photographs only. Image suitability has not been verified.",
            "model":"MobileNetV3 with a binary classifier trained on SMART-OM and CODE",
            "research_output":"OPMD or cancer folder pattern" if margin>=0 else "Normal or variation folder pattern",
            "limitations":"Cannot distinguish cancer from OPMD or exclude disease. No diagnosis or clinical action can be inferred.",
            "review":"Check the original image, site and history. Record clinician findings separately."}


if __name__=="__main__":
    if len(sys.argv)==1:
        train()
    else:
        print(json.dumps(draft(sys.argv[1]),indent=2))
