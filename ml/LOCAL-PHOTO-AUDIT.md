# Local oral image evidence audit

An offline, read-only Docker inspection counted ZIP members and checked metadata. These are aggregate inventory results. No patient records, images or credentials are included. A diagnosis reported in a paper does not establish a specimen link for each local photograph.

| Collection | Local evidence | Grouping and reference standard |
|---|---|---|
| [Karnataka Oral Images v2](https://data.mendeley.com/datasets/mhjyrn35p4/2) | 165 benign and 158 malignant originals, 2,270 augmented copies. Only numeric image names, no manifest. | The authors describe consultation with doctors. No documented patient key or universal biopsy confirmation. Exclude augmented copies. |
| [Bangladesh BMIOCD v1](https://data.mendeley.com/datasets/x4rkbb9zbk/1) | 800 JPEGs from four institutions, 330 cancer and 470 non-cancer. | The record describes clinical confirmation. No patient crosswalk or pathology reports. Institution holdout cannot certify patient separation. |
| [SMART-OM](https://www.nature.com/articles/s41597-026-06954-5) | 2,469 original views including 20 cancer photos. Using the normalized filename stem and descriptor column B, including numeric values, 16 cancer photos have unique matches. None of those 16 matches the current SMITA numeric participant prefix plus separator. | The paper describes clinical and histological cancer diagnosis. Keep all cancer photos outside patient-grouped evaluation until identifiers can be reconciled. Do not guess identities from filename numbers. |
| [CODE v1](https://doi.org/10.6084/m9.figshare.30550889.v1) | 790 retained originals across 110 participant groups. Seven cancer photos carry a distinct acquisition marker. | Workbook IDs support grouping. Image annotations provide the labels. No image-to-specimen linkage verified. See `code_cohort.py` for exclusions. |
| [OralTriD](https://pmc.ncbi.nlm.nih.gov/articles/PMC13052149/) | 808 images, 808 annotations and 808 unique CSV IDs. | The study reports 350 people, sometimes multiple views, with evaluation including biopsies. The CSV identifies images without a patient key. The three lesion categories do not include a cancer class. |
| [SinaiU-OMP](https://data.mendeley.com/datasets/y9cjhmf8rz/1) | 300 histology fields across five classes. | These are tissue sections. No paired oral camera photographs were found. |

None of these local collections establishes an independently verified, patient-disjoint cancer photo benchmark with per-image pathology linkage. Keep exploratory scores separate from claims about clinical performance.
