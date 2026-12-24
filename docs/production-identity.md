# Production identity setup

Before switching traffic, validate the deployment against an isolated staging database and verify a recoverable backup. Use the server's environment secret manager. Never put a password or delivery token in Git, in a `VITE_` variable or in build logs.

## First administrator

1. Set `NODE_ENV=production` and omit `SYNTHETIC_TRIAL`, `ENABLE_DEMO_MODE` and the frontend flag `VITE_SYNTHETIC_TRIAL`. Use a strong, private `AUTH_SECRET` of at least 32 characters. Configure persistent Supabase storage before boot.
2. Verify the first administrator's identity independently. If the database has no non-demo administrator, set all three server secrets below before rollout. A database containing only seeded staff will otherwise have no usable staff login.

| Server setting | Required value |
| --- | --- |
| `BOOTSTRAP_ADMIN_NAME` | Verified administrator's full name |
| `BOOTSTRAP_ADMIN_USERNAME` | Unique username starting with `sysadmin.asr.` and a letter or digit. Use letters, digits, dots, underscores or hyphens. Demo names are reserved. |
| `BOOTSTRAP_ADMIN_PASSWORD` | Unique random temporary password, at least 16 characters |

3. After restoring the database, the server inserts a new administrator only when no non-demo system administrator exists. This includes suspended administrators in the existing-account check. Restarts never reset passwords. Partial configuration or a conflicting username stops startup.
4. Sign in as System Administrator, change the temporary password, sign out, then verify a new session. Remove the three bootstrap settings after confirming persistence. Never reuse the initial password. Provision each staff member separately and verify facility and mandal assignments. New passwords require 16 or more characters.
5. The upgrade invalidates prior session signatures. Existing non-demo employees can log in with their personal password and legacy password hashes are upgraded on successful login. Restored demo IDs and demo login names remain blocked. Do not reactivate or repurpose sample accounts.

## Staff onboarding

At production startup the server reserves one medical officer and one ANM username per PHC in the [facility roster](pending-phc-staff.csv). Pending rows have no working password. Startup preserves assigned staff and rejects conflicting facility mappings. Removing a reserved row makes its username available for reservation again at startup. Suspend an assigned employee to retain the account history.

In **Staff User Accounts**, choose **Assign** for the matching PHC and role. Confirm the person's identity, posting and work contact against the facility's records. Leave an unverified position pending. Use a new named account for a replacement or additional employee.

Use [the blank roster](staff-onboarding-template.csv) as a checklist. Keep completed copies outside the repository. Record the designation, name, unique username, mandal, facility and verified work email. Use `subSpecialty` for specialists. Keep passwords out of the roster.

In production, the server generates a new random temporary password on each creation, assignment or reset. It ignores client password overrides and always requires a change on first sign-in. Give only the password from the one-time result panel to the verified recipient through an approved private channel. If that value is lost, reset just that account. A reset revokes the recipient's existing sessions.

Staff select their designation and sign in using the assigned username. They choose a different personal password of at least 16 characters before a session is issued. If an old page still shows a demo guide, open `/latest.html` on the staff website. Preserve pending submissions and local browser data.

| Designation | Username prefix |
| --- | --- |
| anm | anm. |
| phc_officer | phc.mo. |
| specialist | spec.onco. |
| collector | collector.asr. |
| district_admin | dmho.asr. |
| system_admin | sysadmin.asr. |
| diagnostic_center | lab.center. |

## Email verification

For staff-only launches, set `OTP_DELIVERY_PROVIDER=off` and omit email credentials. This keeps citizen sign-in and self-service email recovery disabled. Staff can sign in with their issued credentials.

Citizen email verification and self-service recovery require one configured provider. Missing settings, rejected sends and timeouts return 503. Production responses never include codes. The server does not switch providers after a failure.

### Resend

1. [Verify the sending domain in Resend](https://resend.com/docs/dashboard/domains/introduction). Create a sending-only key restricted to that domain.
2. Configure the server with `OTP_DELIVERY_PROVIDER=resend`, `RESEND_API_KEY` and `OTP_FROM_EMAIL`. Use one plain mailbox address on the verified domain. Display names and the Resend test domain are rejected. Resend enforces domain verification.
3. Restart and verify delivery to an approved test inbox. The [Resend API](https://resend.com/docs/api-reference/emails/send-email) must acknowledge the send with a message ID. This confirms acceptance only. The mailbox owner must still receive and enter the code.

### Existing HTTPS relay

- Set `OTP_DELIVERY_PROVIDER=relay` or omit the provider setting.

- Set `OTP_DELIVERY_URL` to an approved HTTPS service endpoint without embedded credentials, a query string or fragment. Set `OTP_DELIVERY_TOKEN` to a random bearer secret of at least 24 characters.
- The relay receives an authenticated JSON POST containing `email`, `code` (six digits), `purpose` (`citizen_login` or `employee_recovery`) and `expiresAt` (milliseconds since the Unix epoch). It must accept within ten seconds, return a 2xx response and deliver the code only to that email. Do not log message bodies or authorization headers. Redirects are rejected.

### Both providers

- Each challenge expires after five minutes or five incorrect codes. A newly issued challenge replaces the previous one.
- Before enabling staff recovery, verify each work email outside the application. Set `OTP_RECOVERY_EMPLOYEE_IDS` to a comma-separated list of approved employee IDs. Review legacy autogenerated addresses manually. Other staff must request an administrator-assisted reset.
- Validate actual delivery, expiration, rejection and recovery with approved test inboxes before enabling public sign-in. The automated tests use a mock relay and never send messages.

## Legacy patient linkage

A verified citizen's own registration uses the server-authenticated account ID. Shared phones or email addresses no longer grant access. Staff-created records and historic records without a verified `citizenAccountId` remain available to authorized staff, but are hidden from citizen accounts. A trusted registrar must verify the individual and the intended record and arrange an audited link through a controlled data migration. Avoid automatic bulk matching. Recheck the patient identity, photo and notification destination after linking. Unreviewed historic links are a release blocker for citizen access to those records.

## Local verification

Run `node --test server/productionIdentity.check.mjs server/otpDelivery.check.mjs server/careIntegration.check.mjs`. The identity and email tests use in-memory data and mocked providers. They cover bootstrap idempotence, disabled seeded staff, session rejection, forced password setup, provider failures, OTP replay and shared-contact isolation.
