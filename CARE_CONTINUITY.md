# Patient continuity and return visits

## First pilot

Start with one clinic and its ANM team. Keep patient identity, clinical assessment, and task progress separate. A completed phone call, normal screening result or absence of new notes cannot establish stability.

| Stage | Responsible person and required record | Next step |
| --- | --- | --- |
| Registration | Staff verify patient ID and resolve possible duplicates before linking | Open an episode for this concern or select an existing one |
| First check | Screener opens encounter 1, records observations, units, collection time, evidence and missing items | Assign clinical review |
| Review | Clinician signs findings, assessment, rationale and plan | Record referral, tests, medication decisions and named owner with review date or explicit discharge |
| Between visits | ANM logs each contact and outcome against the task | Book, reschedule, or route missed or unreachable cases to the assigned team under clinic policy |
| Return visit | Staff verify identity and open encounter 2 from the booking or task | Clinician compares prior findings, reviews results, adherence, reported side effects and medication changes |
| Reassessment | Clinician signs a new assessment and disposition | Repeat follow-up, escalate with acknowledged handoff, or close with reason after outstanding work is resolved or transferred |

For example, a missed second appointment leaves the review open. Record a missed attendance event and a replacement booking linked to the same task. When the patient returns, display the prior signed plan beside today's blank assessment. Link the completed review to encounter 2. A further review gets a new task pointing to encounter 2. Never overwrite encounter 1.

Show the last signed assessment with author and time, current assessment (initially unassessed), trend (unknown, improved, unchanged or worse), and next action separately. Only clinicians may record stability or urgency. Missing or incomparable measurements remain unknown. Display overdue reviews even when the last assessment said stable. Clinic leads define escalation rules and response times before rollout.

## Fix before pilot

1. In src/components/anm/ANMVisitScheduleView.jsx remove the unconditional slot match and arbitrary patient fallback. Bind slot, task and patient IDs server-side. Show unmatched tasks separately. Test two simultaneous schedules and an empty slot.
2. In src/components/anm/ANMPendingFollowupsView.jsx and server/routes/workflowRoutes.js require real outcomes and explicit transitions. Editing a note must never complete a visit or create a contact. Verify patient scope and assignment on every read and write. Store a local calendar date or a timestamp with offset and clinic timezone. Send ambiguous legacy dates to staff for confirmation.
3. In server/routes/clinicalRoutes.js and workflowRoutes.js consolidate prescribing into one clinician-authorized service. Remove implicit durations and refill allowances. In src/components/clinical/PrescriptionModal.jsx remove invented instructions and registration fallbacks. Block issuance with missing required fields. Verify prescriber identity from the signed order.
4. In src/components/clinical/PatientProfileView.jsx distinguish queued, acknowledged, failed and delivered messages using provider evidence. Record consent and retries.

## Storage and write contract

- Keep patients.id as the identity key. Add episodes(id, patient_id, concern, owner_id, state) and encounters(id, patient_id, episode_id, sequence, occurred_at, recorded_at, author_id, source_task_id, state). Enforce unique(patient_id, sequence) and composite foreign keys to prevent cross-patient links. One patient can have several open concerns.
- Allocate sequence in the server transaction. Use clinical time then sequence for display. Late offline entries retain both times and never renumber signed visits. Use client-generated event IDs with unique constraints and payload comparison. Return the original result for identical retries and flag conflicting reuse.
- Append observations, assessments, contact attempts, lab results, referrals and amendments with actor, time and source. Every correction references the original. Link followups to originating encounter and optional completing encounter. Keep appointments separate from attendance. Record task transitions with owner and timestamps.
- Store medication orders by encounter with drug, strength, dose, route, frequency, duration or explicit ongoing plan, start, instructions, prescriber, signature time and authorized refills. Record continue, replace or stop decisions as linked events. Separate refill request, clinician decision and dispensing. Decrement once on confirmed dispensing with a conditional balance update. Keep the original prescription printable.
- Replace unrestricted JSON replacement in server/db.js with revision checks. Atomically save signed review, orders, task changes, audit and notification outbox. Verify equivalent transaction behavior in server/supabasePersistence.js before enabling remote writes. On conflict retain both drafts for review.
- Migrate additively from a verified backup. Import only explicit historical links, retain source IDs and flag unknown encounters. Never infer links from names or proximity of dates. Compare counts and sample timelines before switching reads. Keep old reads available behind a flag and rehearse restore on a copy.

## Agent plan and verification

Run node scripts/check-care-audit.mjs for synthetic regression checks. Run node scripts/audit-care-continuity.mjs server/data/aarogya.db for local aggregate checks or supply a consistent SQLite snapshot. Use Node 22.13+ with node:sqlite read-only support. The scanner checks field presence, linkage, screening IDs and date format. It cannot verify clinical accuracy, detect fabricated defaults or prove that the local copy reflects remote data.

Proposed scheduled operation after clinic approval and access configuration

- A nightly read-only job runs the scanner against a protected snapshot. Publish aggregate counts only to the authorized quality team. Treat failed runs as unknown. Track unresolved date and linkage issues until staff verify corrections.
- After migration, an in-app rule checks pending tasks, overdue reviews, unacknowledged referrals and results without review. Deduplicate by task and event. Route exceptions to the authorized owner and track acknowledgment. Use the clinic's existing urgent pathway independently of the nightly job.
- A medication check flags unsigned orders, missing instructions and inconsistent refill events for clinician review. No agent may prescribe, decide stability, close tasks, contact patients or change records automatically.

Release tests must cover missed visits, wrong-patient attempts, replayed offline submissions, simultaneous edits, failed order rollback, duplicate dispensing, late results after closure and role isolation. Monitor overdue open reviews, unassigned tasks, unresolved referrals, unlinked orders and duplicate events. Pause rollout on any cross-patient write or lost signed history.
