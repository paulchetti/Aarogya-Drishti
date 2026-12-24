# Evidence review and validation plan

Open the private trial at [Model audit](http://127.0.0.1:4187/model-audit). Choose **Try a conflicting case** to compare a fictional benign image label and a confirmed neck lump. A draft rule tier and a photo prediction remain separate. A flag derived from the image is counted once. Missing details and disagreements go to review. No vote changes a clinical record.

## What runs locally

1. The index reads the bilingual dictionary, preserving source keys, rule IDs and version. The document links are metadata. No external document, chat log, citizen record, Aadhaar data, photograph or model prediction becomes a knowledge entry.
2. Search ranks terms and aliases and screens out weak matches. The comparison in `shared/reviewEvidence.js` uses explicit rules. A rule match does not confirm a disease. The trial can add up to three retrieved Q&A excerpts to the chat prompt if a Gemini key is supplied separately. Automated tests do not demonstrate that a generated answer follows its references.
3. The two four-class ONNX models are replayed against their own test partitions. They cannot emit low-risk OPMD. An abstention is not a normal result. The mapping of the broad precancer folder to high-risk OPMD and pooling of dental conditions under benign require independent review. Neither taxonomy should be treated as confirmed pathology.

## Repeat locally

From the repository root, run `./Audit-Models.ps1` in PowerShell. The evaluation container uses read-only mounts without networking. It verifies the 507 primary manifest entries and resolves the 445 second-manifest entries by content hash. They overlap. It checks splits, filenames by hash, decodability, input dimensions, output order against labels.json and aggregate performance. The score uses Pillow resizing and classifier logits. Full camera, quality, cropping and browser preprocessing are separate tests. Files outside these manifests are not certified. Keep generated aggregates under src/data and rebuild the trial after changes.

```powershell
docker build -q --target checks -t aarogya-local-checks .
docker run --rm --network none -e VERIFY_AUDIT=1 aarogya-local-checks
docker run --rm --network none aarogya-local-checks node scripts/evaluateRetrieval.mjs
docker run --rm --network none -e EVAL_SET=holdout aarogya-local-checks node scripts/evaluateRetrieval.mjs
docker run --rm --network none aarogya-local-checks node knowledge/build.mjs
```

The first question set informed tuning. The second set was also measured during development. Neither provides an independent release evaluation. When revising the index, review changes in wrong matches and abstentions before replacing retrievalAudit.json and holdoutAudit.json with the corresponding JSON outputs. Record the corpus version, benchmark version and results for each release.

## Scale and release

1. Have clinicians review the class definitions, bilingual content and every rule. Record reviewer, date, scope, provenance, approval and expiry per item. Keep rejected material outside the searchable set. Add only reviewed documents with permission, section identifiers and traceable quotations. Rebuild a versioned index and retain the previous version for rollback.
2. Keep patient and image data in separate restricted storage. Confirm permitted uses and assign pseudonymous patient and encounter IDs. Deduplicate exact and near-duplicate frames before partitioning. Keep all images and crops from one patient together. Reserve new facilities, devices and a later collection period for external evaluation.
3. Compare keyword search against hybrid lexical and multilingual semantic retrieval on a development set. Review irrelevant matches, negation, spelling, language mixing, unsupported statements and contradictions. Measure top-1, top-5, unrelated-query rejection and citation support separately. Freeze retrieval rules before a new blinded assessment.
4. Before retraining, obtain independent reference labels and adjudicate disagreements. Include hard negatives and enough cases in every class. Compare paired full and cropped views. Select thresholds on validation data only. Keep the final test sealed. Report per-class sensitivity, specificity, balanced accuracy, calibration, abstention and coverage with patient-level confidence intervals and site/device breakdowns.
5. Agree with clinical owners which endpoint needs 95%, its acceptable uncertainty and coverage, and how missed urgent cases are handled. No automated decision follows from a retrieval score. Keep human review and monitor errors, data drift and override rates in any supervised pilot.
