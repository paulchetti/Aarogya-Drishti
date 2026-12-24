# Storage QA and server promotion

Use this runbook for staff-only manual screening. A test result belongs to the revision, data set and environment named in the result. The eleven historical files missing from the old Render disk have a separate recovery register. Never count fixtures as recovered photographs.

## RACE work cycle for this project

1. **Reproduce** the failure with synthetic records. Capture the Git revision, environment, test identifier, request count and outcome without logging an image, a patient identifier or a token.
2. **Assess** the patient record, submission receipt, private object and independent backup separately. Identify which stage lost the bytes or failed to acknowledge the write.
3. **Correct** the smallest failing stage. Preserve the original submission ID during transport retries. An uncertain result requires reconciliation before a second clinical action.
4. **Evaluate** by replaying the same test, replacing the server and comparing the downloaded bytes. A failed or unrun gate remains open.

## How saving works

    ANM device -> API (one write process) -> SQLite working copy -> TLS PostgreSQL snapshot
                                                     +-> patient, receipt, consent and media reference
                                                     +-> immutable photo and ASR recovery copy
    PHC officer -> authorized API -> linked patient and private image

Production defaults to PostgreSQL for new screening images. A submission decodes a bounded preview of each still image, keeps the submitted bytes unchanged and stages its metadata with the patient and retry receipt. A PostgreSQL transaction stores the snapshot and two immutable image rows. It verifies the size-limited image payload by digest before commit. Authorization is checked before reading an image. The API checks the digest and patient association of the primary copy, then the recovery copy if necessary. If neither is valid, it refuses to serve the file.

### ASR recovery group

The private `public.app_state_snapshots` table uses the following logical paths. Never grant client access to this table.

| Key | Contents |
| --- | --- |
| `primary` and any referenced `care:` chunks | Current application state and image references |
| `media:<id>` | Original submitted photo bytes encoded as Base64, patient association, MIME and SHA-256 |
| `archive:ASR/baseline-v1` | First database-mode recovery point, excluding sign-in sessions and OTP challenges |
| `archive:ASR/points/<uuid>` | Subsequent recovery points created by the administrator |
| `archive:ASR/media/<id>` | Second copy for each new database photo |

Restore a point only in an isolated environment first. Include the corresponding photo rows. Compare every linked photo to the digest in its database path, check that the patient association matches, then verify access with scoped test accounts. Preserve newer submissions. The baseline is created once and will not advance on restarts. ASR shares the database failure boundary. Plan for two Base64 copies of every new file plus database overhead and monitor space before expanding usage.

### Checking a registration

After the administrator completes first sign-in, open **Database Backups** to view the ASR baseline and current photo counts. Opening the panel is read-only. Only **Create recovery point** requests a new snapshot. The panel refreshes every 30 seconds while open. An unknown count means the server could not confirm it. Check the connection and wait for sync before interpreting the result.

For a successful registration with one new photo, expect the current database photo count and the count with both rows present to increase by one, assuming no concurrent uploads. The baseline count stays fixed. Open the saved record again as an authorized staff member to verify the image itself. If fewer pairs than database photos are reported, preserve both copies and investigate the missing rows. Historical links are counted separately.

Every new write has a unique internal identifier. If PostgreSQL disconnects before acknowledging a commit, the API checks the stored identifier before retrying. A different writer's newer state cannot be adopted as confirmation. Keep the original submission ID when retrying an unconfirmed save.

Retain legacy file and private bucket read access for existing links. `MEDIA_STORAGE_MODE=bucket` explicitly selects the previous write path for compatibility rehearsals. Neither a database link nor a backup of a link can recreate a lost original. Never restore a profile picture as a screening photo.

The API waits for PostgreSQL confirmation before acknowledging a patient write. A 503 SAVE_UNCONFIRMED means the working copy may contain an unconfirmed record. Retry with the original body, user and submission ID. A conflicting request returns 409. Do not create a new submission ID to bypass this check. Only clients providing a stable submission ID get this retry protection.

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
