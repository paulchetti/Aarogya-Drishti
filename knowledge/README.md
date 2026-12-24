# Local dictionary retrieval

`retrieve.js` builds an in-memory lexical index from the checked-in oncology dictionary. The [research library](retrieved/README.md) adds source-linked summaries and a separate dataset catalog. The app uses bilingual term matching, concept aliases and links from Q&A IDs to references. It does not fetch linked documents or index patient records.

Run `node --test knowledge/check.mjs` from the repository root. Run `node knowledge/build.mjs` to emit one UTF-8 JSON record per line. The index regenerates on module load, so the app needs no generated file.

```js
import { retrieve } from './knowledge/retrieve.js';
const matches = retrieve('బయాప్సీ', 3);
```

Each match carries a dictionary ID, English and Telugu text where available, a source key, URL if supplied, dictionary version, research status and ranking score. Exact questions and rule IDs rank first. Dictionary aliases boost matches, and rarer terms receive more weight. Ties preserve dictionary order. Unknown terms produce no hits. Queries over 500 characters and invalid limits return an empty list.

Use these results for research lookup only. Show the status and source alongside any retrieved text. Scores measure word overlap and cannot estimate risk or validate a rule. The dictionary includes unvalidated thresholds and translations. Keep its rules separate from clinical decisions.
