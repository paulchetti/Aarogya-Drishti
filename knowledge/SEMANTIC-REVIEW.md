# Semantic search and clinical description review

Open /model-audit#research in the trial. Use the local clinical description
reader with de-identified text. It does not save or transmit the text.
The [ConText study](https://pubmed.ncbi.nlm.nih.gov/19435614/) informed the
distinction between a mention, uncertain wording, historical context and
negation. Our bilingual rules are a limited prototype. Multiple terms in
a clause require manual review. Do not interpret unmatched text or a bare
mention as evidence of disease status.

Choose Clinical glossary to review a term. A specialist account can mark
agreement or flag a version. Each reviewer can read only their own decisions.
The local review database is separate from the clinical records. Feedback
cannot change a clinical rule, train a model or verify a patient outcome.

The optional search ranks curated sources using concept overlap and cosine
similarity. A truncated SVD fit on English citation titles supplies topic
vectors. Telugu uses draft bilingual aliases and has no separately trained
encoder. The source hash and title count live in knowledge/topics.json.
Rebuild after updating the catalog with the following PowerShell commands
from the repository root, using the existing local vision image.

~~~powershell
docker run --rm --network none --memory 2g --mount "type=bind,source=$((Resolve-Path ml).Path),target=/ml,readonly" --mount "type=bind,source=$((Resolve-Path knowledge/retrieved/catalog).Path),target=/catalog,readonly" --mount "type=bind,source=$((Resolve-Path ml/artifacts/grouped-study).Path),target=/out" aarogya-vision /ml/build_topic_vectors.py
if ($LASTEXITCODE) {exit 1}
Copy-Item ml/artifacts/grouped-study/topics.json knowledge/topics.json
~~~

The Docker build reevaluates both modes. The fresh question set for this
release is research-semantic.json. It becomes regression data after this run.
The search modes tied on the held-out questions. Keep semantic search opt-in
and collect independently reviewed, realistic questions before promoting it.
