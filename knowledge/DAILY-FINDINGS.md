# Local test findings

The local Compose trial enables LOCAL_FINDINGS. Sign in as a PHC officer
or specialist, then open /model-audit in the same browser. Daily test findings
refresh every minute. The panel ranks reading topics for the selected days
using model outputs and image quality, then searches the curated library.
The topic mapping is a navigation aid. A matching paper does not confirm a case.

Both photo chat and the inline online scan use POST /api/ai/analyze.
After the server validates the returned report, SQLite atomically increments
knowledge_daily_findings by trial scope, India calendar date, provider,
classification and quality. Unsuitable photos have their own bucket.
There is no scheduled import. Counts survive container recreation in the
records volume. GET /api/research/findings shows the last 30 calendar days.
Older aggregate counts remain stored. No previous tests are backfilled.

The counter contains no photos, identifiers, chat text or report narratives.
Existing application records and audit logs are separate. Built-in previews
marked as samples are skipped. Uploaded files cannot independently prove
their provenance. Counts describe provider responses, including repeats.
Offline-only checks, text chat and failed provider calls are excluded.
Check server logs for storage warnings if a result is missing.

Trial counts are isolated from live counts. Do not enter real patient data
in the trial. No output becomes a verified clinical label, dictionary answer,
screening rule or model update. Use the separate hospital review protocol
for any proposed retraining or accuracy evaluation.
