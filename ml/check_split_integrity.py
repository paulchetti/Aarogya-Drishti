"""Read-only independent audit of local processed files. Prints aggregate JSON only.

From the repository root in PowerShell with the local Dockerfile.audit image:

$flags = foreach ($name in 'manifest.csv','attached-480-manifest.csv','field-multi.npz','tri-128.npz') {
    '--mount'
    "type=bind,source=$PWD/data/oral-screening/processed/$name,target=/audit/processed/$name,readonly"
}
docker run --rm --pull never --network none --read-only --cpus 2 --memory 1g --mount "type=bind,source=$PWD/ml/check_split_integrity.py,target=/audit/check.py,readonly" @flags aarogya-audit

This complements audit.py. It cannot determine identity or clinician approval
from pixels. A missing linkage key means patient separation remains unknown.
"""
from collections import Counter, defaultdict
from pathlib import Path
import csv
import hashlib
import json

import numpy as np


ROOT = Path("processed")
SPLITS = ("train", "valid", "test")
MISSING = {"", "na", "n/a", "nan", "none", "null", "unknown"}


def ensure(condition):
    if not condition:
        raise ValueError("Unexpected audit input schema or incomplete partitions")


def crossed(groups):
    return sum(len(parts) > 1 for parts in groups.values())


def manifest(filename):
    images, patients = defaultdict(set), defaultdict(set)
    missing = unapproved = 0
    counts = Counter()
    with (ROOT / filename).open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            part = row["split"]
            if part == "excluded":
                continue
            digest = row["sha256"].lower()
            ensure(part in SPLITS and len(digest) == 64 and all(c in "0123456789abcdef" for c in digest))
            counts[part] += 1
            images[digest].add(part)
            patient = (row.get("patient_id") or "").strip().casefold()
            if patient in MISSING:
                missing += 1
            else:
                patients[patient].add(part)
            unapproved += row.get("approved") != "yes"
    ensure(set(counts) == set(SPLITS))
    return images, dict(rows=counts, missingPatient=missing, missingApproval=unapproved,
                        repeatedRows=sum(counts.values()) - len(images),
                        crossSplitImages=crossed(images), crossSplitKnownPatients=crossed(patients))


def pixel_key(rgb):
    # Compare identical 128 px tensors after reversing the mask encoder's
    # normalization. Collapse exact horizontal mirrors into the same key.
    ensure(rgb.shape == (128, 128, 3) and rgb.dtype == np.uint8)
    return min(hashlib.sha256(frame.tobytes()).digest() for frame in (rgb, rgb[:, ::-1]))


def field():
    groups, pixels, sources = defaultdict(set), defaultdict(set), defaultdict(set)
    raw_codes = {s: set() for s in SPLITS}
    counts = {s: Counter() for s in SPLITS}
    with np.load(ROOT / "field-multi.npz", allow_pickle=False) as data:
        rows = zip(*(data[k] for k in ("x", "group", "src", "site", "split")), strict=True)
        for rgb, code, source, site, part in rows:
            if part == "omit":
                continue
            ensure(part in SPLITS and -1 <= site < 8)
            pixels[pixel_key(rgb)].add(part)
            sources[source].add(bool(site >= 0))
            counts[part]["oral" if site >= 0 else "other"] += 1
            if site >= 0:
                ensure(str(code).isdecimal())
                raw_codes[part].add(str(code))
                groups[int(code)].add(part)
    for s in SPLITS:
        ensure(counts[s]["oral"] and counts[s]["other"])
        counts[s]["rawOralCodes"] = len(raw_codes[s])
        counts[s]["numericOralCodes"] = sum(s in parts for parts in groups.values())
    return pixels, dict(rows=counts, crossSplitOralCodes=crossed(groups),
                        crossSplitPixels=crossed(pixels), sources=len(sources),
                        sourcesWithBothGateClasses=crossed(sources))


def masks():
    pixels = defaultdict(set)
    with np.load(ROOT / "tri-128.npz", allow_pickle=False) as data:
        x, y = data["x"], data["y"]
        parts = {s: data[s].tolist() for s in SPLITS}
        ensure(len(x) == len(y) and sorted(sum(parts.values(), [])) == list(range(len(x))))
        for s, indices in parts.items():
            ensure(indices)
            for idx in indices:
                rgb = x[idx].transpose(1, 2, 0) * [.229, .224, .225] + [.485, .456, .406]
                ensure(np.isfinite(rgb).all() and rgb.min() > -.001 and rgb.max() < 1.001)
                pixels[pixel_key(np.rint(rgb * 255).astype(np.uint8))].add(s)
        empty = int((y.reshape(len(y), -1).sum(axis=1) == 0).sum())
    return pixels, dict(rows={s: len(ids) for s, ids in parts.items()},
                        emptyMasks=empty, crossSplitPixels=crossed(pixels))


def compare(a, b):
    common = a.keys() & b.keys()
    return dict(shared=len(common), differentPartitions=sum(a[k] != b[k] for k in common),
                firstTestInSecondTrain=sum("test" in a[k] and "train" in b[k] for k in common),
                secondTestInFirstTrain=sum("test" in b[k] and "train" in a[k] for k in common))


if __name__ == "__main__":
    original, first = manifest("manifest.csv")
    attached, second = manifest("attached-480-manifest.csv")
    views, gate = field()
    regions, masks_report = masks()
    print(json.dumps(dict(original=first, attached=second, manifestComparison=compare(original, attached),
                          field=gate, masks=masks_report, fieldMaskPixelComparison=compare(views, regions)),
                     indent=2))
