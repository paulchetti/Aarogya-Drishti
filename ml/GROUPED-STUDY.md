# Oral image study | Research only

Run `./Train-GroupedVision.ps1` from PowerShell with Docker Desktop. Supply
the two original ZIPs under `data/oral-screening/raw/public-v2` and the local
ONNX files listed in `vision_cohort.MODELS`. The build needs package access.
Study containers run offline. Keep the archives, derived features, participant
hashes and research-only ONNX under restricted access. Only aggregate results
are copied into the app. No clinical use or redistribution of patient images.

## Sources and transformations

P D Madan Kumar and colleagues, [SMART-OM v1](https://doi.org/10.6084/m9.figshare.31341790.v1)
(`smart.zip`) and [CODE v1](https://doi.org/10.6084/m9.figshare.30550889.v1)
(`code-v1.zip`), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
We matched clinical annotations to original images, filtered ambiguous labels,
corrected orientation, resized to 224 pixels square, normalized and extracted
frozen features. Annotations are clinical categories. Pathology confirmation
was not established. The original authors have not endorsed this analysis.

## Protocol

SMART yielded 2,338 linked photos. No cancer image had a usable participant
code. Exclude entire groups for cross-code dHash distance up to four bits,
including mirrored comparisons. This heuristic can reject unrelated photos
or miss duplicates. Split remaining codes by maximum label into training,
selection and test sets. Standardize using training data alone. Compare six
balanced logistic heads on two frozen backbones by validation macro recall.
Export the selected head and verify ONNX logits on an original training photograph.
The JSON matrix rows are references and columns are predictions in order
normal, variation, OPMD, cancer. The fourth prediction column is always zero.

CODE is a separate collection in the same programme. Exclude overlapping
numeric codes and suspect duplicate photos. Filename codes cannot guarantee
identity. Different acquisition markers for cancer and controls can confound
results. The accuracy denominator excludes seven out-of-task cancer photos.
Six were called normal and one a variation. Do not use this head for triage.
The existing four-class folder study has different labels and test cases.

## Paired development comparison

The comparison script verifies the archive checksum and the ordered group and
label pairs against the SMART-OM workbook. It reuses the locally extracted
feature cache. Rebuild the cache with the full PowerShell workflow when inputs
change. The original test participants and CODE are excluded. Stratify the
remaining participant codes by maximum label across five folds. Fit scaling
on each training fold only. Compare the original linear setup, summed linear
decision scores from both backbones and a class-balanced radial kernel SVM
using both feature sets. Pool predictions once per photograph. The earlier
model selection used part of this development cohort, so these scores are
exploratory. No candidate replaces the screening classifier.

## Next evaluation

Treat both observed tests as spent for future tuning. Recruit independent
sites with documented training and evaluation permissions. Include benign
mimics and biopsy-confirmed disease, with blinded clinician review, adjudication
and documented follow-up. Keep people and sites separate across partitions.
Before unlocking new results, register the endpoint, referral threshold,
sample size, sensitivity and specificity targets and confidence bounds.
Report missed referrals, unusable images and performance across devices,
sites and demographic groups. Estimate uncertainty at patient level.
