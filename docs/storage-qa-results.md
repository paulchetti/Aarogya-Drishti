# Storage QA result, 24 December 2026

**Lower environment passed. Hosted promotion has not been tested.**

The complete command `npm run qa:release` exited with status 0. This report covers the code and fixtures in this revision. See the [operating runbook](storage-qa.md) for the setup and release criteria.

| Check | Outcome |
| --- | --- |
| Frontend | 259 passed in 62 test files |
| Backend and recovery tests | 26 passed, zero failed |
| Concurrent retries | 12 requests each for registration, manual follow-up and device screening. One accepted result per submission. Conflicting reuse rejected |
| Access | Tajangi ANM upload and medical officer read succeeded. Anonymous and unrelated PHC access denied |
| PostgreSQL 15 over TLS | Both regular and chunked snapshots restored 13 test records, Unicode history, 70 staff slots and media links. Stale writes and a damaged restore were rejected |
| Database unavailable | Injected refusal produced 503 SAVE_UNCONFIRMED. Nine new parallel saves and one replay committed in 115 ms in this run |
| API replacement | Abrupt process termination, empty local SQLite, fresh staff login and exact image reads passed |
| Separate object restore | 11 of 11 synthetic PNG files matched original bytes. Database fallback for a separate upload survived simulated storage outage |
| Read smoke test | 200 empty-directory reads at concurrency 10, p95 12 ms. This is not a clinical workload benchmark |

The database error messages during stale-writer tests and P0001 during deliberate write refusal are expected. The assertions check rejection and recovery.

The local object service simulated Supabase Storage. The separate backup was an in-memory test copy. These tests do not verify hosted storage permissions, real-device uploads, independent production backups, capacity or provider outage recovery. No production changes were made during the QA run.

**Open historical incident**. The last live inventory showed 18 patient records and 11 missing original photos. All 11 links remained in place. None of the synthetic photos were associated with those patients. An exact source backup or verified originals from the responsible staff are required for recovery.
