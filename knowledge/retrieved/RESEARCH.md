# International oral health research brief

## How to use the collection

Open the [research library](http://127.0.0.1:4187/model-audit#research). The quick links select curated records. Choose **Research publications** for citations or **Registered studies** to filter by status and posted results. Clear the search box before switching if you want all records. Search text stays on the local server for catalog lookup. Avoid patient names, images or identifiers.

| Question | Where to look | Interpretation |
|---|---|---|
| How does WHO approach treatment? | [WHO and IARC](who.json) · WHO02, WHO04, WHO06 and WHO10 | Early assessment, referral, diagnosis, treatment planning and symptom relief. Programme guidance and medicines lists do not determine a prescription. |
| What evidence applies to oral cavity cancer? | [International](international.json) · INT09–INT13, [Korean guidelines](korea.json) · KR01, [Philippine guidelines](philippines.json) · PH03 | Match the anatomical site, tissue diagnosis, stage and jurisdiction. Keep broader head and neck trials distinct from oral cavity studies. |
| What did field workers find? | INT08, INT14, INT15, PH04–PH06, PH09 | Record who performed the screen, the reference standard, losses to follow-up, delivery and clinical outcomes. |
| What is being tested? | [Trial metadata](catalog/trials.jsonl) and PH10 | A registration describes a plan. Check live recruitment and results before using it. Laboratory antibacterial activity cannot establish clinical effectiveness. |
| Which populations should be studied? | [China and Taiwan](china.json), [Korea and Japan](korea.json), [Africa](africa.json), [Philippines](philippines.json), [IARC counts](populations.json) | Use local registries and exposure patterns to plan representative sampling. Nationality is not a diagnostic label. |
| Where is the graduate research? | [Ten university records](theses.json) and PH07–PH08 | Distinguish full theses, abstracts and catalogue entries. Seek underlying study reports before treating a thesis as independent evidence. |

## Treatment and field findings

[WHO](https://www.who.int/news-room/fact-sheets/detail/cancer) describes diagnosis and selection among surgical, radiation and systemic treatments. [NCI's oral cavity review](https://www.cancer.gov/types/head-and-neck/hp/adult/lip-mouth-treatment-pdq) explains why location, disease extent and lymph nodes matter. The [Philippine clinical guideline](https://pcs.org.ph/wp-content/uploads/2025/03/HNC_FulltextManuscript_021124-REVISED-copy-v10.logo-name-changes.pdf#page=17) addresses referral, biopsy, imaging and multidisciplinary review. This library does not generate medication orders or recommend a regimen from a picture.

In [Uttar Pradesh](https://pubmed.ncbi.nlm.nih.gov/35040966/), trained workers screened 1,200 people and 1,018 also underwent dentist screening. Agreement with a dentist is different from accuracy against tissue findings. In [Kerala](https://pubmed.ncbi.nlm.nih.gov/15936419/), 3,218 of 5,145 people with positive screens completed referral. Track both the positive screen and what happened next. For the Philippines, [Camiguin school research](https://pubmed.ncbi.nlm.nih.gov/35112386/) illustrates how adherence and added preventive services can affect dental outcomes. It does not evaluate cancer screening.

### Suggested clinic feedback dataset

Use a separate protected system for approved patient-level work. Record a pseudonymous episode code, site, device, image quality, full-frame and crop pairing, clinician interpretation and date, source of reference diagnosis, referral completion, delay, follow-up outcome and reason for disagreement. Include inconclusive results and missing follow-up. Do not treat unknown outcomes as negative. Use the [validation plan](validation.md) before collecting data. Store only reviewed de-identified aggregate findings here.

## Scope and attribution

- **IARC Global Cancer Observatory, Cancer Today, 2024 estimates.** The selected [population sheets](https://gco.iarc.who.int/today/) report both sexes, all ages, lip and oral cavity. Each row links to its table. National counts are not age-standardized rates. The worldwide row includes populations outside this selection. Do not sum it with country rows or combine historical estimates with 2024. Recheck the edition when following an updated source.
- **Europe PMC / MEDLINE.** [Publication queries](catalog/literature.meta.json) include title phrases and country-specific oral health topics. Search is limited to citation fields. The same study may have several publications. Publication titles are not verified conclusions, and records have not all been screened for retractions. Deduplication uses PMID. [Europe PMC service](https://europepmc.org/RestfulWebService).
- **US National Library of Medicine, ClinicalTrials.gov.** [Registry queries and retrieval date](catalog/trials.meta.json). Local processing selects oral-health title or condition terms and deduplicates by NCT ID. Country refers to listed locations. Missing sites and broad disease definitions limit comparisons. The snapshot has 2,245 completed records, of which 236 flag posted results. No posted results flag does not mean no paper exists. [Check the live record and terms](https://clinicaltrials.gov/about-site/terms-conditions) before use. No endorsement is implied.
- **Photos.** Each local JPEG has a [source page, credit and checksum](photos.json). NIH DOC 6 and 9–11 are source links only after rate limiting. [NIH DOC 17](https://commons.wikimedia.org/wiki/File:NIH_DOC_17_Leukoplakia.jpg) shows why clinical appearance and pathology must be separate fields. The [NIDCR teaching guide](https://www.nidcr.nih.gov/health-info/publications/detecting-oral-cancer-guide-healthcare-professionals) illustrates examination views. Do not infer consent to redistribute, train or publish from the availability of a file. Restricted research collections remain link-only.

## Maintenance

The fetcher is `scripts/researchIndex.mjs`. Run it in a disposable Docker checks image with a new staging directory mounted at `/export`, once with argument `trials` and once with `literature`. Review changes in coverage, date, rights and identifiers before replacing current snapshots. A partial run can contain only the finished query groups. Check the query manifests. Verify the mounted trial with `docker exec aarogya-trial-app-1 node server/library.check.mjs`. No background refresh or external publishing is enabled.
