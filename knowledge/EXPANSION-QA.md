# Independent review of the research expansion

24 December 2026 · Research use only

## Final catalog reconciliation

The expanded bibliography stores 52,127 PMIDs. The scope includes oral
conditions, oral oncology and related head and neck oncology. It is a
targeted collection, not a systematic review. The catalog metadata records
each Europe PMC search expression, date window and returned counts.
Some queries search abstracts. Only bibliographic fields are retained.
The registry includes 7,975 NCT IDs, of which 873 have posted results
and 641 are completed with posted results. Study registration does not
establish effectiveness, clinical independence or access to participant data.

The curated library gained 14 glossary terms, 13 PubMed research cards
and nine survivorship and rehabilitation cards. The last nine were added
after the initial 27-card independent review described below. Each group
is searchable separately through the glossary, study and treatment filters.
The previously unmatched PMID 33877855 was retrieved directly. The library
check now compares all 13 PubMed cards to the local index.

The 5,430 semantic vectors were fitted on the expanded title collection.
Their source hash is checked against the mounted catalog. In the reused
English and Telugu QA set the standard ranker found 10 of 16 targets in
its first five results and the topic-assisted ranker found 11. Both rejected
six of eight unrelated questions. This is a regression check only.

## Glossary

I opened each of the 14 NCI source pages linked from [extraTerms.json](retrieved/extraTerms.json) and compared the English summaries with the definitions. All were consistent with the cited meanings. The records contain limitations and draft Telugu text, and both training and clinical use are disabled.

| Records | Scope | Important distinctions |
| --- | --- | --- |
| EXT01–05 | [Stomatitis](https://www.cancer.gov/publications/dictionaries/cancer-terms/def/stomatitis), [dysgeusia](https://www.cancer.gov/publications/dictionaries/cancer-terms/def/dysgeusia), [mucositis](https://www.cancer.gov/publications/dictionaries/cancer-terms/def/mucositis), [lymphedema](https://www.cancer.gov/publications/dictionaries/cancer-terms/def/lymphedema), [paresthesia](https://www.cancer.gov/publications/dictionaries/cancer-terms/def/paresthesia) | A report of a sensation and a visible tissue finding have different evidence requirements. A photo cannot establish a taste or tingling sensation. |
| EXT06–10 | [Glossectomy](https://www.cancer.gov/publications/dictionaries/cancer-terms/def/glossectomy), [neck dissection](https://www.cancer.gov/publications/dictionaries/cancer-terms/def/neck-dissection), [radiation](https://www.cancer.gov/publications/dictionaries/cancer-terms/def/radiation-therapy), [chemotherapy](https://www.cancer.gov/publications/dictionaries/cancer-terms/def/chemotherapy), [immunotherapy](https://www.cancer.gov/publications/dictionaries/cancer-terms/def/immunotherapy) | A procedure name does not establish treatment eligibility, stage or response. |
| EXT11–14 | [Adjuvant](https://www.cancer.gov/publications/dictionaries/cancer-terms/def/adjuvant-therapy), [neoadjuvant](https://www.cancer.gov/publications/dictionaries/cancer-terms/def/neoadjuvant-therapy), [brachytherapy](https://www.cancer.gov/publications/dictionaries/cancer-terms/def/brachytherapy), [reconstruction](https://www.cancer.gov/publications/dictionaries/cancer-terms/def/reconstructive-surgery) | Preserve whether the intervention precedes or follows primary treatment. Brachytherapy is a specific form of radiation therapy. |

### Telugu review priorities

The translations remain drafts. NCI provides the cited English definitions. A Telugu-speaking clinician and language reviewer should check local usage and phrasing before any clinical use. Several search aliases are broader than the underlying term. For example, నోటి వాపు can refer to swelling, రుచి మారడం to a change in taste and మందులతో చికిత్స to treatment with medicine generally. Treat these as retrieval clues only. Do not infer a cause or a specific treatment. The same applies to ప్రధాన చికిత్స తర్వాత when a timing phrase appears without a treatment goal.

### Retrieval boundaries

Keep glossary cards in the term collection and clinical studies in the research collection. Preserve references, limitations and original IDs in search results. Keep them out of the clinical triage rules, automatic training labels and patient-specific treatment recommendations. A specialist's agreement with one version of a definition cannot verify an individual diagnosis. The publication catalog, the trial registry and curated cards may reference the same study. Their counts should be reported separately.

## Research cards

All 13 [research cards](retrieved/newResearch.json) resolved to matching MED records using the [Europe PMC API](https://europepmc.org/RestfulWebService). I checked the reported research topics against the indexed abstracts. This was an abstract-level audit. It did not include independent full-text appraisal or patient-level verification.

| Records | Scope and review result |
| --- | --- |
| EVID01–05 | Neck staging, sentinel biopsy and surgical comparisons. Preserve study-specific eligibility, particularly [early-stage, clinically node-negative disease](https://pubmed.ncbi.nlm.nih.gov/33877855/). A photographed lesion alone cannot establish nodal status. |
| EVID06–09 | Lesion progression reviews. Keep disease present at the first assessment separate from later progression. The [proliferative leukoplakia review](https://pubmed.ncbi.nlm.nih.gov/42823913/) found heterogeneity and insufficient support for routine biomarker-based risk prediction. |
| EVID10–11 | [Dysplasia grading](https://pubmed.ncbi.nlm.nih.gov/34994584/) concerns inter-reader agreement. The authors emphasize substantial variability, limiting interpretation of the apparent advantage of binary grading. [Fibrosis outcomes](https://pubmed.ncbi.nlm.nih.gov/33205543/) vary with recruitment setting. |
| EVID12–13 | The [saliva guideline](https://pubmed.ncbi.nlm.nih.gov/42803738/) limits these diagnostic adjuncts to research. Check newer versions before citing it. The [care interval review](https://pubmed.ncbi.nlm.nih.gov/37614446/) describes population-level timing and cannot prescribe wait times. |

## Duplicate and integrity checks

Across the 27 additions, no duplicate ID, title or URL was found in the curated JSON records after stripping URL fragments and trailing slashes. All 27 have both exclusion flags set to false for clinicalUse and training. The checked files were extraTerms.json and newResearch.json. No extraEvidence.json was present.

At the time of the audit, 12 of the 13 research PMIDs were already present in the local bibliographic index. These cards add source summaries and limitations. Do not count 13 additional unique papers on top of the publication total. The one unmatched PMID was [33877855](https://pubmed.ncbi.nlm.nih.gov/33877855/). Repeat the intersection check after future catalog refreshes. Matching literal URLs and PMIDs cannot rule out distinct publications from overlapping patient cohorts.
