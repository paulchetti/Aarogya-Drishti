"""Read CODE originals with matching image annotations, without extraction.

CODE v1 (10.6084/m9.figshare.30550889.v1, CC BY 4.0), P D Madan Kumar et al.
The spreadsheet confirms identity only. A person may have normal views alongside
an affected view. Never propagate the clinical diagnosis to every photograph.
All v1 cancer originals carry RAG in their filenames, while nearly all controls
carry KSR. Device/site confounding cannot be ruled out by this cohort.
"""
from collections import Counter, defaultdict
from hashlib import file_digest
from io import BytesIO
import json
from pathlib import PurePosixPath
import re
import sys
import xml.etree.ElementTree as ET
from zipfile import ZipFile


def _participants(archive):
    books = [name for name in archive.namelist() if name.lower().endswith('.xlsx')]
    if len(books) != 1:
        raise ValueError('Expected one CODE participant workbook')
    with ZipFile(BytesIO(archive.read(books[0]))) as book:
        strings = [''.join(e.itertext()).strip().upper()
                   for e in ET.fromstring(book.read('xl/sharedStrings.xml'))]
        rows = ET.fromstring(book.read('xl/worksheets/sheet1.xml')).find('{*}sheetData')
        ids = Counter()
        for row in rows:
            for c in row:
                if re.fullmatch(r'B\d+', c.get('r', '')) and c.get('t') == 's':
                    value = strings[int(c.findtext('{*}v'))]
                    if re.fullmatch(r'SMITA\d+', value):
                        ids[value] += 1
    if not ids:
        raise ValueError('No SMITA identifiers in CODE workbook')
    return {key for key, count in ids.items() if count == 1}


def _consistent(label, entry):
    notes = '\n'.join(str(value).lower() for region in entry.get('regions', [])
                      for value in region.get('region_attributes', {}).values())
    location = bool(re.search(r'location\s*:', notes))
    cancer = bool(re.search(r'lesion\s*:\s*neoplasm\s*/\s*cancer', notes))
    opmd = any(value.strip() not in ('no opmd', 'nil', 'none', 'no', '-')
               for value in re.findall(r'opmd[ \t]*:[ \t]*([^\n]+)', notes))
    if label == 3:
        return location and cancer and not opmd
    if label == 2:
        return location and opmd and not cancer
    if label == 1:
        return location and not (cancer or opmd)
    return bool(notes.strip()) and not (location or cancer or opmd)


def iter_code(path):
    """Yield (SMITA participant ID, 0 normal/1 variation/2 OPMD/3 OC, ZIP member)."""
    excluded = Counter()
    with open(path,'rb') as source:
        if file_digest(source,'md5').hexdigest() != '623977ef850839f85aa7dca4e1733e18':
            raise ValueError('CODE v1 checksum mismatch')
    with ZipFile(path) as archive:
        participants = _participants(archive)
        originals = defaultdict(list)
        labels = defaultdict(list)
        counts = Counter(item.filename for item in archive.infolist())
        for item in archive.infolist():
            p = PurePosixPath(item.filename)
            if item.is_dir() or len(p.parts) < 5:
                continue
            folder, group = p.parts[1:3]
            folder = re.sub('[^A-Z]', '', folder.upper())
            label = {'NORMALIMAGES':0, 'VARIATIONFROMNORMALIMAGES':1,
                     'VARIATIONSFROMNORMALIMAGES':1, 'OPMDIMAGES':2,
                     'ORALCANCERIMAGES':3}.get(folder)
            group = group.strip().upper()
            if label is None or group not in participants or counts[item.filename] != 1:
                excluded['unverified_member'] += 1
                continue
            key = group, label
            if p.suffix.lower() == '.json':
                entries = json.loads(archive.read(item).decode('utf-8-sig'))
                labels[key].extend(entries.get('_via_img_metadata', entries).values())
            elif p.suffix.lower() in ('.jpg', '.jpeg', '.png') and re.sub(
                '[^A-Z]', '', p.parent.name.upper()
            ) in ('UNANNOTATED', 'UNANNOTATEDIMAGES', 'UNANNODATED', 'UNANNOATED'):
                originals[key].append(item)

        rows = []
        for (group, label), members in originals.items():
            entries = labels[group, label]
            for item in members:
                name = PurePosixPath(item.filename).name.upper()
                if re.findall(r'SMITA\d+', name) != [group]:
                    excluded['id_mismatch'] += 1
                    continue
                matches = [e for e in entries if e.get('filename', '').upper() == name]
                # CODE v1 renamed cancer photos after VIA labeling. Only permit
                # exact byte size and 1:1 correspondence within a single group.
                if not matches and label == 3 and len(members) == len(entries) == 1:
                    if not re.search(r'SMITA\d+', entries[0].get('filename', ''), re.I):
                        matches = entries
                if len(matches) != 1 or matches[0].get('size') != item.file_size:
                    excluded['no_unique_annotation'] += 1
                    continue
                if not _consistent(label, matches[0]):
                    excluded['annotation_unclear'] += 1
                    continue
                rows.append((group, label, item))
        # Conservatively remove exact duplicate candidates across all groups.
        keys = Counter((item.CRC, item.file_size) for _, _, item in rows)
        seen = defaultdict(set)
        included = Counter()
        for group, label, item in rows:
            if keys[item.CRC, item.file_size] != 1:
                excluded['duplicate_candidate'] += 1
                continue
            included[label] += 1
            seen[label].add(group)
            yield group, label, item.filename
        print('CODE originals', dict(included), 'groups per class',
              {label:len(groups) for label, groups in seen.items()},
              'unique groups', len(set().union(*seen.values())),
              'excluded', dict(excluded), file=sys.stderr)


if __name__ == '__main__':
    sum(1 for _ in iter_code(sys.argv[1]))
