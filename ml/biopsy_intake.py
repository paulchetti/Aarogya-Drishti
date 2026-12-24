"""Offline structural audit only. Never import into the application or RAG."""
import csv
import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path
from PIL import Image

COMMON = 'site patient lesion specimen'
PHOTOS = COMMON + ' photo sha256 role modality prebiopsy permission deidentified'
PATHOLOGY = COMMON + ' diagnosis signed adjudicated'

def require(ok, reason):
    if not ok:
        raise ValueError(reason)

def rows(root, name, schema):
    with (root/name).open(encoding='utf-8-sig', newline='') as f:
        reader = csv.DictReader(f)
        require(reader.fieldnames == schema.split(), 'incorrect header')
        for row in reader:
            require(None not in row and all(row.values()), 'incomplete record')
            for key in COMMON.split():
                require(re.fullmatch('[a-f0-9]{32}', row[key]), 'expected opaque tokens')
            yield tuple(row[k] for k in COMMON.split()), row

def audit(root):
    diagnoses, specimens, lesions = {}, set(), set()
    for key, r in rows(root,'pathology.csv',PATHOLOGY):
        require(r['signed']==r['adjudicated']=='yes', 'unverified pathology')
        require(r['diagnosis'] in ('oscc','epithelial_dysplasia','benign'), 'unsupported diagnosis')
        require(key[-1] not in specimens and key[2] not in lesions, 'ambiguous pathology')
        specimens.add(key[-1])
        lesions.add(key[2])
        diagnoses[key] = r['diagnosis']
    people, sites, pixels, matched = {}, {}, set(), set()
    counts = Counter()
    participants = {}
    listed = {'photos.csv','pathology.csv'}
    require(all(p.is_file() and not p.is_symlink() for p in root.iterdir()), 'unexpected entry')
    for key, r in rows(root,'photos.csv',PHOTOS):
        require(key in diagnoses, 'unmatched lesion or specimen')
        role = r['role']
        require(role in ('development','external') and r['permission']==role, 'purpose mismatch')
        require(r['modality']=='clinical_photo' and r['prebiopsy']==r['deidentified']=='yes',
                'photo eligibility failed')
        for index, token in ((sites,key[0]),(people,key[1])):
            require(index.setdefault(token,role)==role,'site or patient crosses roles')
        require(re.fullmatch(r'[a-f0-9]{32}\.jpg',r['photo']), 'invalid photo token')
        path = root/r['photo']
        listed.add(path.name)
        require(path.resolve().parent==root.resolve() and path.stat().st_size<=25000000,'invalid file')
        with path.open('rb') as f:
            require(hashlib.file_digest(f,'sha256').hexdigest()==r['sha256'],'checksum mismatch')
        with Image.open(path) as im:
            require(im.format=='JPEG' and im.width*im.height<=25000000 and not im.getexif()
                    and not any(k in im.info for k in ('comment','xmp','exif')), 'unsafe image or metadata')
            rgb = im.convert('RGB')
            def fingerprint(image):
                return hashlib.sha256(str(image.size).encode()+image.tobytes()).digest()
            digest = min(fingerprint(rgb),fingerprint(rgb.transpose(Image.Transpose.FLIP_LEFT_RIGHT)))
            require(digest not in pixels, 'duplicate pixels')
            pixels.add(digest)
        counts[role+'_'+diagnoses[key]] += 1
        participants.setdefault(role+'_'+diagnoses[key],set()).add(key[1])
        matched.add(key)
    require(matched and matched==set(diagnoses), 'empty or unlinked cohort')
    require(listed=={p.name for p in root.iterdir()},'unlisted files')
    return dict(status='manual_review_required', evaluationApproved=False,
                missingCells=[r+'_'+c for r in ('development','external')
                              for c in ('oscc','epithelial_dysplasia','benign') if not counts[r+'_'+c]],
                patientCounts={k:len(v) for k,v in participants.items()},
                photos=dict(counts), patients=len(people),
                lesions=len(matched), sites=len(sites))

if __name__=='__main__':
    try:
        print(json.dumps(audit(Path('/incoming'))))
    except ValueError as e:
        sys.exit('Blocked intake. '+str(e) if type(e)==ValueError else 'Blocked invalid data')
    except Exception:
        sys.exit('Blocked unreadable intake')
