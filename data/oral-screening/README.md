# Oral-image training data

This directory is intentionally excluded from Git. It may contain clinical images and must only hold de-identified, licensed material approved for this project.

## Drive dataset inventory (audited 18 November 2026)

The supplied folder contains 512 JPEGs in 11 source folders: Normal oral cavity (20), Suspected oral cancer lesions (50), Oral precancerous lesions (66), Oral ulcers & benign lesions (86), Dental caries (57), Root-canal treated teeth (60), Tooth extraction sites (28), Gum diseases/gingival lesions (31), Fungal infections/candidiasis (20), Oral infections (32), and Other conditions (62).

Place its contents under `raw/`, retaining the source-folder names. Do **not** put images in `public/` or commit them. Before training, create `processed/manifest.csv` with `python ml/prepare_dataset.py`.

The source data is suitable only for prototype decision support: its labels are coarse, small, imbalanced, and lack documented patient-level ground truth. It cannot substantiate a diagnostic or clinical-accuracy claim. The pipeline purposely maps non-supported/ambiguous classes to `INDETERMINATE` and requires an external held-out evaluation before activation.

## Source-to-screening mapping

| Source folder | Screen class |
| --- | --- |
| Normal oral cavity | `NORMAL` |
| Suspected oral cancer lesions | `SUSPICIOUS_MALIGNANCY` |
| Oral precancerous lesions (leukoplakia/erythroplakia/OSMF) | `OPMD_HIGH_RISK` |
| Oral ulcers & benign lesions; Dental caries; Root-canal treated teeth; Tooth extraction sites; Gum diseases/gingival lesions; Fungal infections/candidiasis; Oral infections | `BENIGN` |
| Other conditions | `INDETERMINATE` (not used as a disease-training target) |

Run the trainer only after a clinician has reviewed these mappings, the licence/consent is recorded, duplicates are removed, and the split is patient/group-level where identifiers exist.
