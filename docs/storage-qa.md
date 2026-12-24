# Storage QA and server promotion

Use this runbook for staff-only manual screening. A test result belongs to the revision, data set and environment named in the result. The eleven historical files missing from the old Render disk have a separate recovery register. Never count fixtures as recovered photographs.

## RACE work cycle for this project

1. **Reproduce** the failure with synthetic records. Capture the Git revision, environment, test identifier, request count and outcome without logging an image, a patient identifier or a token.
2. **Assess** the patient record, submission receipt, private object and independent backup separately. Identify which stage lost the bytes or failed to acknowledge the write.
3. **Correct** the smallest failing stage. Preserve the original submission ID during transport retries. An uncertain result requires reconciliation before a second clinical action.
4. **Evaluate** by replaying the same test, replacing the server and comparing the downloaded bytes. A failed or unrun gate remains open.

## How saving works

    ANM device -> API (one write process) -> SQLite working copy -> TLS PostgreSQL snapshot
                      |                              |
                      +-> private object store       +-> patient, receipt, consent and media reference
                           upload, re-read bytes
    PHC officer -> authorized API -> linked patient and private image

The new upload path confirms private bucket permissions and compares the downloaded object against the submitted bytes before recording the path. A failed object write or verification can leave an unreferenced object. Registration and follow-up preserve the image inline in the database on that failure. Direct media-only upload returns an error instead. Track inline growth and reconcile unused objects before any retention cleanup. Never make a bucket public to fix viewing.

The API waits for PostgreSQL confirmation before acknowledging a patient write. A 503 SAVE_UNCONFIRMED means the working copy may contain an unconfirmed record. Retry with the original body, user and submission ID. A conflicting request returns 409. Do not create a new submission ID to bypass this check. Only clients providing a stable submission ID get this retry protection. A snapshot is a database recovery point. It cannot reconstruct an external object.

## Lower environment

Use a clean checkout, Node 22 with npm, Docker in Linux container mode and the official postgres:15 image. Build dependencies may require network access. The rehearsal runs in a separate network namespace with loopback only. It publishes no ports and mounts no application data. No production secrets, real patient fixtures, billing or cloud credentials are required.

    npm ci
    npm run qa:release

For just the storage rehearsal use npm run qa:storage. The Docker runner creates an isolated PostgreSQL server with an ephemeral TLS certificate, exercises normal and chunked snapshots in distinct databases, and starts the production Node API with empty in-memory SQLite. The local object service imitates the subset of the Storage API used here. The runner removes its generated database container and image tag on exit. Expected injected failures include stale snapshot writes, refused database updates and object-store outages. The process exit status and final assertions determine the result.

| Gate | Required evidence |
| --- | --- |
| Identity | Initial password change, disabled demos, 70 reserved slots, named staff assignment, session revocation |
| Routing | Assigned PHC can retrieve the record and photo. An unrelated PHC and anonymous reader cannot retrieve the photo |
| Concurrency | Twelve simultaneous retries per workflow produce one result. Conflicting reuse is rejected |
| Object integrity | Read back exact bytes. Reject public buckets, changed bytes, invalid type and unrelated buckets |
| Save failure | No success on refused database write. Replay the same request exactly once after recovery |
| Restart | Force-stop the API, start fresh, sign in again, read the database fallback and all fixture photos |
| Recovery | Reject a stale writer, reject a damaged restore, verify the separate object backup and restored image bytes |
| Offline | A matching manual photo receipt clears the queue without requiring AI. A missing receipt stays pending for review |

## Hosted staging and production

| Stage | Topology | Promotion criteria |
| --- | --- | --- |
| Local QA | Disposable API, real local PostgreSQL, simulated object service | All local assertions pass |
| Hosted staging | Separate Render service, Vercel preview pointing only at staging, separate Supabase project and private bucket | Test with the same artifact, real provider keys and synthetic records. Upload, download, independently back up, restore into a clean target, replace the API and recheck all bytes |
| Production | Production-only origins, signing secret, TLS database and private storage. Single active writer | Freeze writes, reconcile pending queues, preserve database plus private objects, run a rehearsed migration, verify counts and scoped reads, then permit traffic |

Keep staging and production secrets separate. Disable demo mode and diagnostic AI, leave OTP off for staff-only operation and use assigned accounts. Never copy production medical records into a public preview. Keep photos, keys and completed staff rosters out of Git. Rehearse backup recovery under a separate access boundary. Verify restore access and retention with the data owner.

During cutover stop the old writer before starting the new one. A legacy instance can flush stale state during shutdown. Check the final database version after shutdown and again after the new instance starts. Verify the administrator and assigned staff counts, total registrations, all existing media references and the ability to reopen a newly saved synthetic photo after a restart. Watch for a second writer or delayed shutdown. If a check fails, pause writes, preserve both states and reconcile new submissions before restoring. Never restore a database over newer confirmed patient changes.

## Sizing and operating limits

Start with one always-on API process close to the database and private bucket. Increase CPU and memory on that single writer first. The SQLite snapshot architecture does not support independent API writers. Before scaling horizontally, move mutable records, permissions and unique submission receipts into transactional PostgreSQL tables, store media separately, and test two writers against a disposable database.

Measure expected peak registrations and follow-ups, upload sizes, p95 and p99 save latency, memory, database commit duration, snapshot size, object read failures, inline fallback frequency and monthly storage growth in hosted staging. Repeat at twice the measured peak with synthetic data and test cold starts. Use the measured bottleneck and required recovery time to choose hosting capacity. The small local correctness fixture cannot size production.

Stop promotion on lost bytes, duplicate records, incorrect facility access, an unconfirmed success response or failed restore. Alert on any failed sync or storage verification and reconcile it with the responsible staff member. Keep the eleven historical missing references marked unresolved until an exact original with verified patient and visit provenance can be restored. Do not substitute similar photographs.
