# Regional oral photograph evidence review

**No reviewed source met all four criteria** for a patient-independent, biopsy-confirmed oral cancer photo evaluation. The criteria were clinical oral photographs, a cancer diagnosis linked to pathology for each relevant lesion, recoverable patient grouping across views, and documented access and reuse rights. This review did not download any new patient data.

## China · OralTriD

The [research paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC13052149/) describes 808 photographs from 350 patients in Shanghai and clinical workups including biopsies. The [Zenodo release](https://doi.org/10.5281/zenodo.15702341) uses CC BY 4.0. The three classes are oral lichen planus, leukoplakia and benign ulcers. None is an oral cancer class.

An offline Docker inspection of the existing archive found 808 JPEGs, 808 JSON annotations and one CSV. The CSV has 808 distinct IDs across 808 rows, an index, class, split and three class indicators. A unique image ID cannot group multiple photographs of the same patient. The inspection found no explicit patient grouping or per-image pathology field. The clinical workup description cannot establish a biopsy result for each photograph. Retain only for exploratory lesion segmentation or its stated three-class task.

## Italy · PhotoMOCI

The [Kaggle release](https://www.kaggle.com/ds/6080111) describes labels based on clinical observations and provides COCO annotations. It states 700 images, but the reported class counts of 253 aphthous, 257 traumatic and 220 neoplastic sum to 730. Reconcile these counts with the authors before reporting a sample size. The [published benchmark abstract](https://pubmed.ncbi.nlm.nih.gov/42918944/) and [publisher page](https://doi.org/10.1007/s10278-026-02373-5) did not establish a public image-to-patient key or biopsy linkage.

The card specifies [CC BY-ND 4.0](https://creativecommons.org/licenses/by-nd/4.0/). Do not assume permission to distribute adapted images. Obtain a rights review before downstream release and request documented pathology and patient linkage before considering validation.

## Brazil · NDB-UFES and clinical photographs

[NDB-UFES version 4](https://data.mendeley.com/datasets/bbmmm4wgr8/4) offers CC BY 4.0 access to 237 histopathology samples representing 77 lesions from 69 patients. Oral pathologists reached consensus on the diagnoses. The images depict tissue under a microscope. They cannot evaluate a phone camera classifier.

The [Brazilian clinical photograph study](https://www.frontiersin.org/journals/oral-health/articles/10.3389/froh.2025.1659323/full#data-availability-statement) directs researchers to request data from the corresponding author. No public download with verifiable patient linkage and reuse terms was established. No request was sent.

## Egypt and Türkiye

The [Cairo University study](https://link.springer.com/article/10.1186/s12903-024-04347-x) compared clinical images with histopathology. Its data availability statement points to the manuscript. No standalone photograph archive with patient grouping and lesion-level reference results could be verified. The article license alone does not establish access to the original clinical archive.

The [Turkish retrospective pilot](https://pmc.ncbi.nlm.nih.gov/articles/PMC13230416/) describes anonymized intraoral photographs and specialist annotation in CranioCatch. The public paper did not establish a downloadable image collection with patient identifiers, biopsy linkage and dataset reuse permissions. Keep both studies as research references.
