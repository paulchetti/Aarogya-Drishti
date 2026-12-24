# Patient care backend

## How a visit is stored

1. Select the registered patient by ID. New NCD screenings, outreach, lab orders, documents and prescriptions require a verified patient link. Old rows without a reliable ID stay outside scoped lists until reviewed. The server checks staff scope and matched citizen records independently of the UI.
2. In Patient profile → Visits, a PHC officer or specialist records the reason for a new cycle, findings, assessment, medication review and plan. The server assigns the logged-in author and recording time. A clinical review is distinct from a screening, appointment, home contact or medication event.
3. Review and Refer create a dated clinical task assigned to the recording clinician. For Refer, first create a referral and select it in the visit. A specialist acknowledges the handoff in Visits. This records receipt only. Acknowledgment does not resolve lab work or complete the next visit.
4. At return, select the originating task. The server closes that task and records the new visit in one transaction. A separate concern can start its own cycle without disturbing other pending reviews. Discharge closes only the selected cycle and rejects an unacknowledged linked handoff. The clinician must still check other outstanding care.
5. ANM staff record outreach with explicit outcomes. Only verified bookings can link a slot to a follow-up. Rebooking an already linked task needs separate handling. Completing outreach cannot close clinical reviews or mark clinical stability.

## API and consistency

- GET /api/patients/:id/visits returns newest visits, open review tasks, unacknowledged handoffs, access flags and nextBefore. Pass before=the last sequence for the next page. The default limit is 20 and maximum 50. Filter with cycle=the root encounter ID. Pending tasks and handoffs remain patient-wide.
- POST to the same path with a unique id, next patient sequence, concern or sourceTaskId, findings, stability, medications, plan, disposition, optional prescriptionIds and records containing kind and id. Supported links include lab, document, note, screening and referral. Non-discharge decisions require dueDate (YYYY-MM-DD in India) and priority. The server checks every link against the patient. Retry the same body after a lost response. Reload and reconcile on conflict.
- POST /api/patients/:id/handoffs/:referralId/acknowledge records specialist identity and time. The original referral snapshot remains attached to the visit.
- The order endpoints accept requestId. Preserve it and the identical payload on retry. The specialist form supplies it. Legacy clients without a key do not have duplicate protection. Orders are issued separately from the visit, and staff explicitly select orders reviewed at that visit.
- Prescription events record requests, decisions, dispensing, stopping and replacement. Actions use expectedSeq. The authorized balance changes at confirmed dispensing. Historical orders with missing details are not silently completed.

## Data layout

| Data | Storage and boundaries |
| --- | --- |
| Identity and current state | patients.data_json retains a header and a digest manifest. Legacy full records remain readable. |
| History | patient_blocks holds timeline, screening history, oral photos, clinical notes, appointments, investigations and update requests in groups of 16 entries per field. Groups start at the oldest end. A prepend normally touches only the newest block. Each block is verified on hydration. The first normal save converts a legacy record atomically. |
| Concurrency | A header digest travels with server-loaded objects. A stale object cannot overwrite a newer header. This protects read-modify-write operations inside the server. It does not merge offline edits or validate a client's original baseline. |
| Care cycles | care_cycles tracks concern, owner and closure. cycle_visits links encounters to their cycle. Visits use unique IDs and patient-wide sequence numbers. visit_records retains reviewed references and selected summaries. care_handoffs tracks acknowledgment. |
| Operational data | followups, appointment_followups, clinician_schedules, lab_orders, ehr_documents, prescriptions, prescription_events and order_receipts retain their separate lifecycles. Blob storage and uploaded files need separate backup. |

Visit history is paginated. Existing full-profile and directory services still hydrate legacy arrays. Sixteen entries is a record count, not a file-size limit. A large image can still make one block large.

## Deployment and recovery

1. Test with a recent Node 22 release or newer and an isolated DB_PATH and UPLOADS_DIR. Back up SQLite consistently, preserve uploads and any existing remote snapshot. Run node scripts/audit-care-continuity.mjs followed by the snapshot path before and after the upgrade. Reconcile ambiguous dates and unidentified legacy records manually.
2. Startup creates the new tables and adds nullable prescription fields. No historical dates, assessments or visit numbers are inferred. Check PRAGMA integrity_check and PRAGMA foreign_key_check. A previous app version cannot hydrate converted histories. Roll back only with a matching database and application, preserving subsequent changes for reconciliation.
3. Supabase snapshots remain optional. Keep one writer. Existing backups remain readable. Set CARE_CHUNKED_SNAPSHOTS=1 only after testing on a separate database. On the next write, each table becomes ordered 256 KiB byte chunks with a primary manifest. Unchanged content is reused. New chunks, manifest replacement and cleanup share a PostgreSQL transaction. Readers verify digests and counts before restoring SQLite. The application recognizes a chunked primary on restart even after the flag is removed. Older readers cannot use that primary.
4. Restore into a clean database. Missing tables in a legacy snapshot retain local rows. The snapshot bridge still builds an in-memory copy and runs asynchronously. Check lastError and lastSyncedAt before relying on a restart. It does not provide synchronous remote durability or replace versioned backups. No live Supabase migration was performed.
5. Verify local behavior with the commands below. Run a separate staging rehearsal with the actual remote configuration before enabling chunked uploads. Validate staff permissions, notification delivery, review ownership and operational escalation procedures with the clinic.

~~~sh
node scripts/check-encounters.mjs
node scripts/check-care-audit.mjs
node --test server/careIntegration.check.mjs server/patientBlocks.check.mjs server/appointmentFollowups.check.mjs server/supabasePersistence.check.mjs
npm test
npm run build
~~~

## Login workflow and district oversight

Each user signs in separately. The next team reads persisted records with its own session. No role needs another person's login or password.

| Login | Where to look | Work that passes to another role |
| --- | --- | --- |
| Citizen | My care journey and own patient profile | Review linked records, submit requested information, request eligible refills and view appointments |
| ANM | Care workflow and District messages | Select a registered patient, record screening or outreach and hand off clinical review to a PHC clinician |
| PHC medical officer | Care workflow and patient Visits | Record assessment, medication review and plan, order investigations, request specialist review and schedule return |
| Diagnostic centre | Care workflow and assigned laboratory orders | Record sample and report progress for the assigned centre |
| Specialist | Care workflow and patient Visits | Acknowledge handoffs and record the specialist review and orders |
| DMHO or District Collector | District overview, Mandals, ANMs, Doctors and Sent flags | Read operational metrics, inspect de-identified rows, call a staff contact or flag a message to an ANM |
| System administrator | Employee management | Provision staff accounts and maintain directory details |

The DMHO and Collector have separate logins with the same reporting permissions. Neither has an approval queue or a clinical write path. No patient workflow waits for a district message or decision. The district API allowlist lives in shared/districtAccess.js. The reporting view is scoped to this single district installation.

### Reading the dashboard

- Select a count, risk segment, chart month or pending item to inspect matching rows. Each page has up to 25 records. Select a row for staff details where available. The staff directory is shown separately when a record cannot be reliably attributed.
- The district trend shows six complete calendar months in India. The forecast is an estimate of current-month scan volume using the preceding three complete months. It is withheld if any of those months lacks recorded activity. High-risk counts are screening results, not confirmed diagnoses or population prevalence.
- Mandal performance groups recorded service areas. ANM history separates NCD screening, assigned follow-up status and outreach recorded by the completing staff account. Historical names can only match unambiguously. Missing evidence stays unattributed.
- Contact cards use active staff directory entries. A valid Indian mobile number opens the device dialer with a tel link. Number formatting cannot verify ownership. Use verified directory information for real calls. Do not call trial contacts.
- An official can send an ANM a short operational message. It appears in Sent flags and the recipient's Care workflow inbox. The inbox refreshes on opening and once per minute. This does not initiate an SMS or create an approval task. Leave patient identifiers out of messages.
