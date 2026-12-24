# Hospital-side feasibility check

Use only with institutional approval inside the custodian's approved environment.
Keep all real files outside this project, cloud sync and the knowledge base.
Run separately from the application. No files are copied to the model.

Prepare two UTF-8 CSVs and de-identified JPEGs in a single folder.
Use these exact header lines for photos.csv and pathology.csv respectively.

~~~text
site,patient,lesion,specimen,photo,sha256,role,modality,prebiopsy,permission,deidentified
site,patient,lesion,specimen,diagnosis,signed,adjudicated
~~~

- Use random 32-character lowercase hex tokens for all four keys and JPEG
  stems. Keep the re-identification key with the custodian. Use stable patient
  tokens across sites and splits. Do not use medical record numbers.
- One pathology record per sampled lesion and specimen. Use oscc,
  epithelial_dysplasia or benign and yes for signed and adjudicated only
  after clinical verification. OPMD alone cannot establish dysplasia.
- Use a filename ending in .jpg, the file's lowercase SHA-256 digest,
  development or external for role and the corresponding permission,
  clinical_photo for modality and yes for prebiopsy and deidentified.
- A site investigator must verify anatomical match, timing, report authenticity,
  consent and data-use terms, visible identifiers, metadata, image quality,
  other near-duplicates and overlap with all previous cohorts. Flags alone
  cannot prove any of these. The check only compares the supplied batch.
- This subset supports linkage review. Selecting only biopsied lesions can
  distort screening performance. See [hospital protocol](HOSPITAL-VALIDATION.md).

From the project root with the local aarogya-vision image and a custodian-set
BIOPSY_INPUT environment variable pointing to the approved folder, use PowerShell.

~~~powershell
docker run --rm --network none --read-only --memory 1g --mount "type=bind,source=$((Resolve-Path ml/biopsy_intake.py).Path),target=/check.py,readonly" --mount "type=bind,source=$env:BIOPSY_INPUT,target=/incoming,readonly" aarogya-vision /check.py
~~~

Nonzero exit blocks intake. Successful output is for local manual review only.
Suppress small cells before sharing any approved aggregates.
