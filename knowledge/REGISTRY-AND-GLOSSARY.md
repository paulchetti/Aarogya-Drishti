# Registry and glossary expansion

The publication index remains at 100,000 distinct PMIDs. The four expanded
collections are measured separately and overlap.

| Collection | Before | After | Counting method |
| --- | ---: | ---: | --- |
| Registry | 7,975 | 13,948 | Unique ClinicalTrials.gov NCT identifiers |
| Curated library | 344 | 407 | Unique source cards including glossary terms |
| Glossary | 33 | 58 | Clinical terminology cards |
| Topic vocabulary | 8,037 | 14,995 | Nonzero 64-dimensional vectors |

## Registry

The [condition search](../scripts/expandRegistry.mjs) added 4,862 records.
The [oncology search](../scripts/oncologyRegistry.mjs) added a further
1,111 by searching registry terms and filtering titles and conditions.
Both jobs preserve existing records. This is an additive snapshot, so
check live registry pages for enrollment and results changes.
The registry includes dental disease, oral health, prevention, surgery,
oral cancer and broader head and neck oncology. The cancer keyword filter
can miss records or match incidental mentions. It does not classify diagnoses.

## Curated sources

The new cards cover [20 clinical studies](retrieved/clinicalStudies.json),
[18 prevention and exposure studies](retrieved/preventionStudies.json) and
[25 terms](retrieved/clinicalLexicon.json) sourced from the NCI Dictionary
of Cancer Terms. The studies are summaries of abstracts indexed in the
existing catalog. Multiple papers can describe a single trial. The
glossary supports exact names in the local mention reader. Telugu aliases
aid search and require further clinical and language review.

## Semantic vocabulary

The [offline build](../ml/build_topic_vectors.py) uses title words found
in at least four records and adjacent two-word phrases appearing in at
least twelve. It retains 10,322 individual words and 4,673 phrases. It
does not join words across sentence boundaries. After changing the
catalog, rerun the workflow in [semantic review](SEMANTIC-REVIEW.md).

Both search modes retrieved the expected source in the top five for
10 of 16 previously used questions. Both rejected 6 of 8 unrelated
questions. Keep semantic ranking optional. These regression results
provide no evidence of a clinical accuracy improvement.
