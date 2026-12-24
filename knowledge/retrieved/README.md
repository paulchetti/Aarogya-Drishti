# Aarogya Drishti research library

[Open the trial](http://127.0.0.1:4187/model-audit#research) · [Combined JSON Lines export](library.jsonl) · [Evaluation protocol](validation.md)

Start with the [international research brief](RESEARCH.md). The combined export contains 62 dictionary entries and 279 curated records. These include 169 IARC population rows (168 national or territorial records plus a world estimate), 16 photograph records and 12 thesis references. The 12 local photographs are separate files. The larger [publication](catalog/literature.jsonl) and [trial](catalog/trials.jsonl) indexes stay separate for paginated search. They contain bibliographic or registry metadata, not full articles or patient records. Different indexes may refer to the same work.

Edit the source JSON records and regenerate the export. The trial reads the curated files directly. Its catalog and photo folders are mounted read-only. The study metadata and treatment summaries are for literature search. Only selected WHO summaries and the bilingual reference cards are eligible to supplement the dictionary in the chat prompt. The retrieval benchmark below scores the dictionary card ID only.

## Evidence boundaries

Each of the 18 QA IDs links to at least one related reference. A linked reference may cover only part of a question. It does not validate the entire answer or the triage score. Telugu summaries need bilingual clinical review. The trial compares confirmed intake findings and eligible image reports locally. Optional online trial chat receives only the linked English research summaries as additional retrieval context. Its ordinary user prompt and conversation still go to the provider when enabled. Dataset catalog records stay out of that context.

## Evaluation record

| Question set | First match | Top five | Unrelated correctly rejected |
|---|---:|---:|---:|
| Development | 35/36 | 35/36 | 12/12 |
| Previously used for tuning | 24/24 | 24/24 | 16/16 |
| Fresh internal QA, English | 10/12 | 12/12 | 5/8 |
| Fresh internal QA, Telugu | 10/12 | 12/12 | 7/8 |

The new QA questions were written by an agent. They are synthetic, small and not independent clinical validation. Four irrelevant questions produced a match. Do not use the first hit to assign a diagnosis. Search rank, answer fidelity, and screening sensitivity are separate outcomes. Freeze this benchmark as regression data. Collect a separate clinician-scored evaluation including code switching, transliteration, regional speech, ambiguous requests and negation. Compare the current vocabulary against [AI4Bharat IndicXlit](https://indicnlp.ai4bharat.org/indic-xlit/) on romanized Telugu before considering integration.

## Priorities for the next image study

1. Use the [CODE publication](https://pmc.ncbi.nlm.nih.gov/articles/PMC13639976/) to plan normal-view quality testing. Its 5,386 normative images among 5,566 mean an always-normal baseline reaches 96.8% with zero abnormal detections. Verify participant overlap with SMART first.
2. Seek approved access to [MeMoSA](https://pmc.ncbi.nlm.nih.gov/articles/PMC13284209/) for cross-site validation. Separate referral labels from pathology and isolate hospitals, patients, repeated visits, crops and duplicates. Check cohort-specific permission before use.
3. Retain a new local cohort for prospective evaluation. Use the [protocol](validation.md) for adjudication, reference standards, confidence intervals, safety review and clinical oversight. No dataset was merged or used to retrain the current models.

## Repeat from the repository root in PowerShell

```powershell
docker build --target checks -t aarogya-local-checks .
docker run --rm --network none -e VERIFY_AUDIT=1 aarogya-local-checks
docker run --rm --network none -e EVAL_SET=challenge aarogya-local-checks node scripts/evaluateRetrieval.mjs te
docker run --rm --network none --mount "type=bind,source=$((Resolve-Path knowledge/retrieved).Path),target=/export" aarogya-local-checks sh -ec "node knowledge/build.mjs > /export/library.jsonl"
```
