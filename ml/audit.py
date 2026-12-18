"""Local-only integrity checks. Run from the repository root."""
import argparse
import csv
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path

CLASSES = ['NORMAL', 'BENIGN', 'OPMD_HIGH_RISK', 'SUSPICIOUS_MALIGNANCY']
SPLITS = ('train', 'valid', 'test')


def audit(rows):
    counts, issues = Counter(), Counter()
    patients, images = defaultdict(set), Counter()
    for row in rows:
        split = row.get('split')
        if split == 'excluded':
            continue
        if split not in SPLITS or row.get('label') not in CLASSES:
            issues['Unknown label or split'] += 1
            continue
        counts[split, row['label']] += 1
        patient = (row.get('patient_id') or '').strip().casefold()
        if patient in ('', 'na', 'n/a', 'nan', 'unknown', 'null', 'none'):
            issues['Missing patient code'] += 1
        else:
            patients[patient].add(split)
        if row.get('approved') != 'yes':
            issues['Missing independent approval for training'] += 1
        path = Path(row['image_path'].replace(chr(92), '/'))
        row['image_path'] = str(path)
        if not path.is_file():
            issues['Missing file'] += 1
            continue
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        images[digest] += 1
        if digest != row.get('sha256'):
            issues['File hash mismatch'] += 1
    for values in patients.values():
        if len(values) > 1:
            issues['Patients crossing splits'] += 1
    for n in images.values():
        if n > 1:
            issues['Duplicate images'] += n - 1
    for split in SPLITS:
        for label in CLASSES:
            if not counts[split,label]:
                issues['Empty class / split combinations'] += 1
    return counts, issues


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--manifest', default='data/oral-screening/processed/manifest.csv')
    parser.add_argument('--annotations', type=Path)
    parser.add_argument('--output', type=Path, default=Path('data/oral-screening/processed'))
    args = parser.parse_args()
    with open(args.manifest, encoding='utf-8-sig', newline='') as source:
        rows = list(csv.DictReader(source))
    args.output.mkdir(parents=True, exist_ok=True)
    if args.annotations:
        if not args.annotations.is_dir():
            raise SystemExit('Missing annotation directory')
        by_hash = {r['sha256']: r for r in rows}
        seen = set()
        for file in args.annotations.glob('*.json'):
            entry = json.loads(file.read_text(encoding='utf8'))
            key = entry['sha256']
            if key not in by_hash or key in seen:
                raise SystemExit('Unknown image or conflicting reviews. Adjudicate before importing.')
            seen.add(key)
            row = by_hash[key]
            row.update({field:entry[field] for field in ['patient_id','reviewer','label','evidence']})
            if entry.get('version') == 2:
                dictionary = Path(__file__).resolve().parents[1]/'aarogya-drishti-ai/oncology_dictionary.json'
                sites = json.loads(dictionary.read_text(encoding='utf8'))['sub_sites']
                row['site'] = next((s['id'] for s in sites if s['en']==entry['site']), '')
                row['outline'] = json.dumps(entry['outline'])
                row['oral'] = '1' if entry.get('oralConfirmed') is True else ''
                for index in range(6):
                    field='feature'+str(index)
                    row[field]=entry.get(field,'')
            row['approved'] = 'no'
            if row['label'] == 'INDETERMINATE':
                row['split'] = 'excluded'
        if not seen:
            raise SystemExit('No review files found')
        with (args.output/'candidate.csv').open('x', encoding='utf8', newline='') as out:
            writer = csv.DictWriter(out, fieldnames=list(dict.fromkeys(k for r in rows for k in r)))
            writer.writeheader()
            writer.writerows(rows)
    counts, issues = audit(rows)
    page = """<!doctype html><meta charset=utf-8><title>Research dataset audit</title>
    <style>body{max-width:820px;margin:5% auto;font:17px system-ui;color:#163a40;padding:16px}
    table{width:100%;border-collapse:collapse}th,td{padding:10px;text-align:left;border-bottom:1px solid #ccc}
    th{background:#075d56;color:white}li{margin:8px}</style>
    <h1>Oral screening dataset</h1><p>Active images by existing split. Excluded images are omitted.</p>
    <table><tr><th>Class<th>Train<th>Validation<th>Test"""
    for label in CLASSES:
        page += '<tr><td>'+label+''.join(f'<td>{counts[s,label]}' for s in SPLITS)
    page += '</table><h2>'+('Training blocked' if issues else 'Integrity checks passed')+'</h2><ul>'
    page += ''.join(f'<li>{key} — {n}</li>' for key,n in issues.items())
    page += '</ul>Checks cover exact file duplicates and supplied patient codes only. Clinical validity and consent require separate review.'
    (args.output/'audit.html').write_text(page, encoding='utf8')
    print(sum(counts.values()), 'active images', dict(issues))
    if issues:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
