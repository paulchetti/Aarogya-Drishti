"""Curate the attached Drive download before prototype training.

Exact and visually near-identical photographs are grouped so that a view cannot
leak into both training and evaluation.  Any group containing conflicting
screening labels is quarantined rather than silently assigned a label.
"""
from __future__ import annotations

import argparse
import hashlib
from collections import defaultdict
from pathlib import Path

import pandas as pd
from PIL import Image
from sklearn.model_selection import train_test_split

from prepare_dataset import label_for_folder


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open('rb') as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def dhash(path: Path) -> int:
    # Robust to a re-encoded/resized copy while deliberately conservative.
    with Image.open(path) as image:
        gray = image.convert('L').resize((9, 8))
        px = list(gray.getdata())
    value = 0
    for row in range(8):
        for col in range(8):
            value = (value << 1) | int(px[row * 9 + col] > px[row * 9 + col + 1])
    return value


def find(parent: list[int], i: int) -> int:
    while parent[i] != i:
        parent[i] = parent[parent[i]]
        i = parent[i]
    return i


def union(parent: list[int], a: int, b: int) -> None:
    a, b = find(parent, a), find(parent, b)
    if a != b:
        parent[b] = a


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--raw', default=r'C:\Users\poitd\Downloads\drive-download-20261118T052937Z-1-001')
    parser.add_argument('--output', default='data/oral-screening/processed/attached-480-manifest.csv')
    parser.add_argument('--quarantine', default='data/oral-screening/processed/attached-480-quarantine.csv')
    parser.add_argument('--distance', type=int, default=3, help='near-duplicate dHash Hamming threshold')
    args = parser.parse_args()

    files = [p for p in Path(args.raw).rglob('*') if p.suffix.lower() in {'.jpg', '.jpeg', '.png', '.webp'}]
    records = []
    raw_root = Path(args.raw)
    for path in sorted(files):
        # A few Drive classes contain subfolders (e.g. OSMF); the top-level
        # Drive folder is the supplied label, never the incidental subfolder.
        source = path.relative_to(raw_root).parts[0]
        records.append({'image_path': str(path), 'source_label': source, 'label': label_for_folder(source), 'sha256': sha256(path), 'dhash': dhash(path)})
    parent = list(range(len(records)))
    for i in range(len(records)):
        for j in range(i):
            if records[i]['sha256'] == records[j]['sha256'] or (records[i]['dhash'] ^ records[j]['dhash']).bit_count() <= args.distance:
                union(parent, i, j)
    groups = defaultdict(list)
    for i, item in enumerate(records):
        groups[find(parent, i)].append(i)
    kept, quarantined = [], []
    for group_id, indices in groups.items():
        labels = {records[i]['label'] for i in indices}
        # Do not turn unlabelled/other images into a disease target.
        if len(labels) != 1 or 'INDETERMINATE' in labels:
            for i in indices:
                quarantined.append({**records[i], 'group_id': group_id, 'reason': 'cross_label_conflict' if len(labels) != 1 else 'indeterminate_source'})
            continue
        representative = records[indices[0]].copy()
        representative['group_id'] = group_id
        representative['group_size'] = len(indices)
        kept.append(representative)
    frame = pd.DataFrame(kept)
    train, holdout = train_test_split(frame, test_size=.30, random_state=42, stratify=frame.label)
    valid, test = train_test_split(holdout, test_size=.50, random_state=42, stratify=holdout.label)
    frame['split'] = 'unassigned'
    frame.loc[train.index, 'split'] = 'train'
    frame.loc[valid.index, 'split'] = 'valid'
    frame.loc[test.index, 'split'] = 'test'
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    frame.to_csv(args.output, index=False)
    pd.DataFrame(quarantined).to_csv(args.quarantine, index=False)
    print(f'input={len(records)} kept_representatives={len(frame)} groups={len(groups)} quarantined={len(quarantined)}')
    print(frame.groupby(['split', 'label']).size())


if __name__ == '__main__':
    main()
