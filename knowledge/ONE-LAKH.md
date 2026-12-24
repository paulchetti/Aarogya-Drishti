# Publication expansion

The catalog counts distinct PubMed identifiers. A publication may describe
the same people, trial or data as another publication. A citation is a
discovery aid. It has no authority to establish a diagnosis or clinical rule.

## Sources and selection

The original collection is preserved. Three batches use the
[Europe PMC REST service](https://www.ebi.ac.uk/europepmc/webservices/rest/)
to obtain bibliographic fields from records with source MED. No abstracts,
full texts, case photographs or participant details are added by this import.

1. Oral subject searches use indexed terms for neoplasms of the mouth,
   gingiva, palate, lip and tongue.
2. Anatomical site searches cover salivary glands, jaw, mucosa, oropharynx,
   oral lesions, neck dissection and rehabilitation.
3. Broader head and neck oncology title searches supplement these topics.

Each batch has a page budget. The search is targeted and incomplete.
Import group is the first batch that supplied a new PMID. Overlapping
queries do not imply separate patient cohorts. The manifest in
`retrieved/catalog/literature.meta.json` records query strings, candidate
counts, exclusions and input hashes. The anatomical batch is capped at
24,000 additions with priority for mucosal and oral lesion titles, leaving
some space for broader oncology. Ties within each priority use a stable
hash of each PMID so concurrent download order cannot decide the cutoff.
Title-based notice screening of new records cannot determine retraction
status reliably. Inspect each source before using it as evidence.

## Rebuild and verify

Use isolated containers with the catalog mounted at /export. Capture
the original ID list before importing using scripts/auditLakh.mjs with
its capture argument and original.jsonl in a private /qa directory.
Run scripts/oralDeep.mjs, scripts/siteDeep.mjs and scripts/neckDeep.mjs
against the same snapshot. After all writers finish, run scripts/mergeDeep.mjs
offline. The merge refuses an insufficient pool and leaves an existing
target-size catalog untouched. Run scripts/auditLakh.mjs again with the
same /qa directory to check retention. Candidate files are local checkpoints.
The final catalog and manifest are the inputs for serving and verification.

Rebuild topic vectors following [the semantic index instructions](SEMANTIC-REVIEW.md).
Rebuild the local trial and run server/library.check.mjs to verify the
catalog, publication filters, registry counts and semantic source checksum.
In the research library choose Research publications and use Import group
to distinguish discovery sources. The glossary and reviewed cards remain
separate collections.
