# One lakh publication catalog audit

On 24 December 2026, the [offline audit](../scripts/auditLakh.mjs) verified **100,000 unique PubMed identifiers** in the merged catalog. It compared the complete set against a private pre-merge snapshot and retained all 52,127 original PMIDs. The expansion added 47,873 PMIDs.

The manifest and row counts matched. Every row was a publication with a title, a year and a PubMed URL matching its identifier. No PMID was malformed or repeated. The check ran in read-only Docker without network access, so it verified URL structure only.

## Findings for review

- 11,710 citations lacked a DOI. Among 88,266 distinct normalized DOIs, 21 occurred across 45 rows. Separate PMIDs may describe the same study.
- Recorded years ranged from 1903 to 2027. Check the 107 records dated 2027 before using them in time-based analyses.
- 189 titles contained possible retraction, withdrawal or concern wording. Title matching can miss notices and flag unrelated material. Verify current publication status before relying on a paper.
- A rough title scan matched oral or dental terms in 67,619 titles and other head-and-neck terms in a further 21,689. The remaining 10,692 matched neither list. These keyword counts do not verify topic relevance, clinical quality or independent study populations.

The SHA-256 digest of all lexicographically sorted PMID strings, each followed by a newline, was `54e14badd5d07d39ed2587a4a83a5bf5f3558bef94e725ddc0ff39bd84677b82`. The digest covers identifiers only. No full-text or clinical validation was performed by this audit.
