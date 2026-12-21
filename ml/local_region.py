"""Private CPU-only exploratory overlays, never a clinical finding.

Both segmenters were trained without normal controls. Agreement is a stability
filter only. Hand images were the main negative examples for the view gate.
"""
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent / "artifacts"
FIELD = ROOT / "field-multi" / "field-research.onnx"
SEGMENT = ROOT / "tri-transfer" / "segment.onnx"


@lru_cache(maxsize=2)
def _session(path):
    import onnxruntime as ort
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    return ort.InferenceSession(str(path), opts, providers=["CPUExecutionProvider"])


def _tensor(image):
    rgb = image.convert("RGB").resize((128, 128), Image.Resampling.BILINEAR)
    pixels = np.asarray(rgb, dtype=np.float32)
    x = (pixels / 255 - [.485, .456, .406]) / [.229, .224, .225]
    return np.ascontiguousarray(x.transpose(2, 0, 1)[None], dtype=np.float32)


def _view(x):
    logits, = _session(FIELD).run(["oral"], {"image": x})
    if logits.shape != (1, 2) or not np.isfinite(logits).all():
        return "uncertain"
    p = np.exp(logits[0] - logits.max())
    oral = p[1] / p.sum()
    return "accepted" if oral >= .90 else "rejected" if oral <= .10 else "uncertain"


def check_view(image):
    """Coarse oral-vs-hand gate. Acceptance does not verify oral anatomy."""
    try:
        return _view(_tensor(image))
    except Exception:
        return "uncertain"


def _summarize(masks):
    if masks.shape != (4, 128, 128) or not np.isfinite(masks).all():
        return None
    mean = masks.mean(axis=0)
    region = mean >= .4
    area = region.sum()
    if not .01 <= region.mean() <= .45 or (mean >= .8).sum() < .10 * area:
        return None
    # Abstain if either model or orientation disagrees with the average.
    for estimate in masks:
        candidate = estimate >= .4
        if 2 * (candidate & region).sum() < .70 * (candidate.sum() + area):
            return None
    y, x = np.where(region)
    x0, x1 = int(x.min()), int(x.max()) + 1
    y0, y1 = int(y.min()), int(y.max()) + 1
    if area < .4 * (x1-x0) * (y1-y0) or min(x0, y0, 128-x1, 128-y1) < 1:
        return None
    return {"source":"experimental", "box":[x0/128, y0/128, x1/128, y1/128],
            "framePercent":round(float(region.mean()*100), 2)}


def locate(image):
    """Return a stable experimental region only. Box uses normalized xyxy."""
    try:
        x = _tensor(image)
        if _view(x) != "accepted":
            return None
        masks = []
        for model in (FIELD, SEGMENT):
            for step in (1, -1):
                data = np.ascontiguousarray(x[..., ::step])
                raw, = _session(model).run(["mask"], {"image":data})
                if raw.shape != (1,1,128,128) or not np.isfinite(raw).all():
                    return None
                masks.append(1/(1+np.exp(-np.clip(raw[0,0,:,::step], -40, 40))))
        return _summarize(np.stack(masks))
    except Exception:
        return None
