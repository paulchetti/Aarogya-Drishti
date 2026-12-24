# Aarogya Drishti release checklist

Use the trial only for fictional records. The running public API was on `ba078cb3` during review. It accepts demo credentials and must stay out of real clinical use. A Git push alone does not update that backend.

## Before switching traffic

1. Follow [production identity setup](production-identity.md). Provision an individually assigned administrator through server secrets, change the initial password, then create separate staff accounts. Confirm each officer's facility and mandal. Demo credentials cannot be reused. Test delivery to approved inboxes before opening citizen access. Do not put secrets in Git or send them in chat.
2. Use a separate Supabase project for staging. Set `SUPABASE_DB_URL` and, if necessary, `SUPABASE_DB_CA` through the server secret manager. Confirm TLS, schema permissions and available space. Use one writer. Keep the confirmed backup of the old database and the private photo objects outside the deployment before upgrading. Test restoration on an isolated approved copy.
3. For production, review historic test records, unverified account links, missing consents and missing photo associations with the data owner. Do not automatically reassign or delete records. Review old offline queues before changing versions. Sync pending work using its original account and reconcile outstanding submissions. Clear legacy browser caches only after confirmation.
4. Verify `SUPABASE_URL`, `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY`, and the private `SUPABASE_STORAGE_BUCKET` if using object storage. For disk storage, verify a persistent mount and separate protected backup of `UPLOADS_DIR`. Check a consented test upload after redeployment. Recovery points include references to external files only.
5. Keep `CLINICAL_AI_ENABLED=0` until clinical and data-governance owners approve the model, intended use, review process and data destination. Aadhaar exchange remains unavailable. Validate Telugu labels, Android camera capture, microphone, two-device calls, connection loss and return on the actual equipment. Test the reminder and escalation process with staff.
6. Set `NODE_ENV=production`, strong `AUTH_SECRET`, `ALLOWED_ORIGINS` including the exact website origin, and the frontend `VITE_API_URL` to the approved API origin. Omit all trial flags. Branch previews use `PREVIEW_API_URL` or same-origin only. Use the same reviewed revision for both services. Confirm hosting capacity, uptime requirements and monitoring with the owner before authorizing any paid plan.

## Cutover and recovery

Pause writes and let the old process finish its final backup before starting the new writer. Keep the original service isolated during migration. Check the deployed revision in the host console. The production health endpoint reports liveness only. Check **Database sync** in the administrator dashboard for a confirmed snapshot and create a manual recovery point. This copies database state within the same PostgreSQL database, excluding sessions and OTP challenges. It does not protect against loss of the entire database.

Reconcile authorized record counts, check the same fictional registration from ANM and PHC accounts, verify the original photo, and confirm a different facility cannot retrieve it. Repeat after a restart. Verify referral, specialist review, lab, prescription and patient follow-up before releasing traffic. If recovery fails, isolate the failed deployment and preserve its state. Reconcile newer submissions before restoring a known-good copy. Do not run two release versions against the same primary or silently revert real patients to demo access.

## Isolated checks

Run `npm test`, `npm run build` and the Node integration checks in `server/*.check.mjs` appropriate to the environment. The release check runs inside the built non-root production container with networking disabled. Never run broad test globs against production.

`server/backupRecovery.check.mjs` requires `NODE_ENV=test`, TLS, an empty disposable PostgreSQL database on 127.0.0.1 named `ad_restore_qa` or `ad_chunk_qa` and the roles `anon` and `authenticated`. Use a fresh database for each run. Set `CARE_CHUNKED_SNAPSHOTS=1` for the chunked test. A rejected stale write is expected. The script verifies that an independent recovery point remains restorable after the primary changes.
