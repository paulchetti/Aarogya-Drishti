# Independent review of pathology-linked oral photographs

**Decision on 24 December 2026** — No candidate below establishes a ready external validation cohort. Reviewed public text, captions and access terms only. No patient files were acquired, access requests sent, or candidate images ingested. This review does not verify the visual content or original timestamps of any figure.

## Source decisions

| Primary source | Finding | Intake decision |
| --- | --- | --- |
| [Delayed diagnosis after dental treatment, PMC4165143](https://pmc.ncbi.nlm.nih.gov/articles/PMC4165143/) | Figure 3 reports TNM staging. Figure 4 depicts a gingival growth after extraction and mentions biopsy confirmation of squamous cell carcinoma. | Exclude Figure 3. Keep Figure 4 as a literature lead only. Its caption leaves capture timing relative to biopsy unresolved. Verify rights separately. |
| [Tongue lymphoepithelial carcinoma, Figure 1](https://doi.org/10.3390/diagnostics11061039) | Panels a/b concern the first visit and an inconclusive biopsy. Panels c/d concern a later mass and invasive squamous cell carcinoma on the second biopsy after 11 months. The report discusses a final lymphoepithelial carcinoma diagnosis. | Never assign the second result to the first photograph. Keep the visits together by participant. Ask a pathologist to adjudicate the final subtype against the target label definitions before considering either time point. |
| [Dorsal tongue case series, Figure 1](https://link.springer.com/article/10.1186/s13000-024-01487-0#Fig1) | The caption pairs clinical and histological panels a/b, c/d, e/f and g/h by case. The fourth case concerns a minor. The paper describes surgical material available on request. | Exclude g/h from adult research. The three other pairs are case illustrations. The pairing does not verify prebiopsy capture, signed reports or permission for secondary patient-data use. |
| [Tongue carcinoma after transplantation, Figures 1 and 3](https://link.springer.com/article/10.1186/s43163-026-01048-w#Fig1) | The narrative describes incisional biopsy confirmation of the clinical lesion in Figure 1. Figure 3 illustrates the later surgical specimen. Earlier lichenoid findings lacked biopsy confirmation. | Treat as one published case. Distinguish the index biopsy from the surgical specimen. Do not extend the diagnosis to earlier findings. |
| [Taiwan screening study, Figures 1 and 2](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0244740) | The study enrolled 134 high-risk participants. Figure 1 illustrates an ulcer. Figure 2 shows a protocol. Adjacent narrative describes inflammation without dysplasia after clinical suspicion of cancer. The listed supplement is a PDF. | No explicit specimen identifier in the Figure 1 caption. Do not infer an image label from surrounding text, initial suspicion or aggregate histology counts. |
| [Peradeniya full paper](https://www.diva-portal.org/smash/get/diva2%3A1889404/FULLTEXT01.pdf#page=2) and [Zenodo v1](https://zenodo.org/records/10664056) | The paper reports 3,000 images from 714 participants. Histological confirmation varied by category, covering 100% of oral cancer, 56.4% of oral potentially malignant disorders and 15.4% of benign cases. The public record describes image-level clinical labels and separate patient metadata. | Restricted. Request terms require official affiliation, noncommercial use and attribution, and expressly prohibit modifications and adaptations. Do not assume permission for cropping or training. A case-level percentage cannot identify the sampled lesion in each photograph. |

The first two figure checks used indexed source text because direct article access was limited. For both Springer reports, review the individual credit lines and attribution conditions under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) before any reuse. A publication licence cannot establish whether the intended study has clinical consent, data access or institutional approval. Recheck terms with the custodian for each proposed use.

## Intake verification

Follow-up after this review updated the checker to reject unlisted files and exact horizontal mirrors, include dimensions in pixel fingerprints and flag missing classes by role. Six offline regression tests passed. The original probe observations below describe the earlier version. No software check verifies specimen identity or clinical accuracy.

Reviewed [the structural checker](biopsy_intake.py) and [its use instructions](BIOPSY-INTAKE.md). Ran [the four existing tests](test_biopsy_intake.py) successfully in the local offline Docker image with a read-only filesystem and temporary synthetic fixtures. No clinical data was mounted. Additional synthetic probes yielded the following results.

| Probe | Observed behaviour | Implication |
| --- | --- | --- |
| One development image, one condition, no external site | Manual review required | Structural success sets no minimum cohort, class balance or independent-site requirement. |
| Horizontally mirrored image in another role | Manual review required | Exact pixel checks miss transformed copies. Check near duplicates across all prior cohorts, including crops, bursts, mirrors and re-encoded frames. |
| An unlisted extra file in the intake directory | Manual review required | Inventory the directory separately. Never transfer a directory merely because listed rows passed. |
| JPEG with EXIF or pathology with no linked photo | Blocked | Keep a separate visual review for burned-in identifiers and a custodian review for correct lesion mapping. |
| Two specimens assigned to one lesion | Blocked | Reconcile repeat biopsies and resections before intake. Retain the full timeline at the hospital. Never choose a result merely to satisfy uniqueness. |
| Solid-colour images with different dimensions but identical decoded RGB byte sequences | Blocked as duplicate pixels | The digest omits dimensions. Review suspected collisions without assuming distinct people are identical. |

## Before any evaluation

1. Have the custodian reconcile stable participant, visit, anatomical side, lesion, capture time, biopsy time and signed pathology result. The checker accepts declarations about consent, timing, de-identification and adjudication without inspecting the evidence. No combination of opaque tokens proves an anatomical match.
2. Review sampling discordance, unresolved pathology, clinical variation and missing follow-up explicitly. A clinical OPMD diagnosis alone cannot establish epithelial dysplasia. Do not force an uncertain or unsupported finding into the benign class.
3. Assess leakage across submissions and source institutions using a custodian-controlled linkage process. The checker compares only the current batch. Distinct tokens can still describe the same person or site. Report unique participants by role and reference class separately from photo counts.
4. Use the [hospital protocol](HOSPITAL-VALIDATION.md) to prespecify outcomes and assess verification bias. A biopsy-selected series cannot establish performance in consecutive community screening. Keep clinical decisions, model training and retrieval ingestion blocked pending separate review.
