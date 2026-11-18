"""Build a reviewed manifest; images never leave the local training volume."""
from __future__ import annotations
import argparse
import hashlib
from pathlib import Path
import pandas as pd
from sklearn.model_selection import train_test_split

def label_for_folder(name: str) -> str:
    """Map the supplied Drive folder names without relying on exact punctuation."""
    key = name.lower()
    if 'normal oral' in key:
        return 'NORMAL'
    if 'suspected oral cancer' in key:
        return 'SUSPICIOUS_MALIGNANCY'
    if 'precancerous' in key or 'leukoplakia' in key or 'erythroplakia' in key:
        return 'OPMD_HIGH_RISK'
    if any(token in key for token in ('ulcer', 'benign', 'dental caries', 'root canal', 'tooth extraction', 'gum disease', 'gingival', 'fungal', 'candidiasis', 'oral infections')):
        return 'BENIGN'
    return 'INDETERMINATE'

def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open('rb') as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--raw', default='data/oral-screening/raw')
    parser.add_argument('--output', default='data/oral-screening/processed/manifest.csv')
    args = parser.parse_args()
    raw = Path(args.raw)
    records, seen_hashes = [], set()
    for directory in sorted(path for path in raw.iterdir() if path.is_dir()):
        source, label = directory.name, label_for_folder(directory.name)
        for image in directory.rglob('*'):
            if image.suffix.lower() in {'.jpg', '.jpeg', '.png', '.webp'}:
                image_hash = sha256(image)
                if image_hash in seen_hashes:
                    continue
                seen_hashes.add(image_hash)
                records.append({'image_path': str(image), 'source_label': source, 'label': label, 'sha256': image_hash})
    frame = pd.DataFrame(records)
    if frame.empty: raise SystemExit('No images found. Copy the audited Drive folders into data/oral-screening/raw first.')
    # Do not train on the ambiguous catch-all source folder.
    usable = frame[frame.label != 'INDETERMINATE'].copy()
    train, holdout = train_test_split(usable, test_size=.30, random_state=42, stratify=usable.label)
    valid, test = train_test_split(holdout, test_size=.50, random_state=42, stratify=holdout.label)
    frame['split'] = 'excluded'
    frame.loc[train.index, 'split'] = 'train'; frame.loc[valid.index, 'split'] = 'valid'; frame.loc[test.index, 'split'] = 'test'
    output = Path(args.output); output.parent.mkdir(parents=True, exist_ok=True); frame.to_csv(output, index=False)
    print(frame.groupby(['split', 'label']).size())

if __name__ == '__main__': main()
