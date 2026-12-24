# Updating the local research library

## Clinical terminology expansion

Run `node scripts/researchIndex.mjs clinical` in the research container
with the existing catalog directory mounted at /export. This mode extends
the existing PMID index. The four title searches cover dysplasia and related
lesions, oral and tongue cancer sites, pathology features and lesion evaluation.
It downloads metadata only. Retain the generated query history. Each query
has its own date range. The latest import date does not signify a complete
refresh of older topics.

The clinical glossary combines morphological terms and pathology terms in
the curated library. Preserve source URLs, search aliases, limitations and
both exclusion flags. Search aliases are draft vocabulary. They cannot
extract assertions or reliably interpret negation from a report.

The latest evaluation compares the frozen first bilingual ranker in
`scripts/researchRankV1.mjs` with the revised ranker on identical records.
The three earlier QA sets are development data. The new
`research-audit-next.json` pairs were held out for the first evaluation.
The rerun on future builds is a regression test. Fresh evaluation requires
another unseen set. Both languages missed the Taiwan mobile triage study
and WHO essential medicines list within five results. Review numerical
expressions, official list titles and location aliases next. Consult fluent
reviewers on Telugu equivalents for specificity and risk estimation.

1. Use Daily test findings to identify frequent topics. Count repeated
   analyses as repeated requests. Never interpret counts as disease prevalence.
2. Review the private `published-cases/review-queue.json` produced by
   `ml/published_cases.py`. Its text filters find possible illustrations.
   They cannot establish specimen linkage, permission for training or diagnosis.
3. Have a researcher check the primary article, figure, visit, pathology,
   license and corrections. Ask another reviewer to check these independently.
   Reject ambiguous pairings. Record only the reviewed citation and a brief
   summary with limitations in `retrieved/reviewedCases.json`. Follow its
   schema and keep clinicalUse and training false. Do not include patient data.
4. Check exact ID retrieval, duplicate IDs, source URLs and exclusions with
   `node --test knowledge/check.mjs` in the Docker checks image. Use the same
   corpus for both rankings. The build regenerates `src/data/researchAudit.json`
   using `scripts/evaluateResearch.mjs`. Inspect /model-audit#research after
   the local rebuild. The curated search is separate from the full publication
   catalog, the clinical dictionary and image models.
5. The first two sets (research-holdout and research-confirmation) informed
   tuning. The research-blind set was evaluated after freezing the ranking.
   All three are now regression checks. Before another ranking change, reserve
   fresh questions and acceptable IDs independently. Include unsupported queries
   and inspect misses in each language. Translations share topics and are not
   independent clinical observations. Verify translated terms with fluent
   clinical reviewers before patient-facing use.

For the next review prioritize Telugu queries where the expected source
was absent from the first five. Record whether the gap arose from vocabulary,
word endings, missing content or ranking. Do not add rules keyed to a test
question or its expected answer.

## Gaps observed after freezing

The Davao dental student outreach question missed PH06 in both languages.
The English search returned nothing. Review whether the overlap rule rejects
valid paraphrases. Telugu also missed Egyptian microscopy (AF10), Hong Kong
registry statistics (CN10) and the oral microbiome thesis (TH05). Review
geographical name variants, inflected nouns and technical synonyms with a
Telugu reviewer. These are proposed investigations, not verified causes.
