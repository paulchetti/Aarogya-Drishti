  # Aarogya Drishti

A React and Express application for oral-health screening workflows, referrals, teleconsultation, longitudinal records, and health-program administration. The application is clinical decision support; it does not replace examination or diagnosis by a qualified clinician.

## Architecture Overview

- **Frontend**: React 18 + Vite (`src/`) with role-based portals (`ANMPortalLayout`, `PHCDashboard`, `SpecialistDashboard`, `DiagnosticCentreDashboard`, `DistrictAdminDashboard`, `SystemAdminDashboard`, `CitizenPortalLayout`), bilingual English/Telugu context, offline-first cache & sync queue, and live Gemini Vision oral screening UI.
- **Backend**: Express 5 (`server/index.js`) running on Node.js (`>=22.5.0`) with built-in SQLite (`node:sqlite` `DatabaseSync` at `server/data/aarogya.db`).
- **Authentication & RBAC**: Server-side PBKDF2 password hashing, HMAC-signed Bearer session tokens, forced first-login password change, in-app 6-digit verification code workflows (for employee password recovery and citizen OTP sign-in), and persistent audit logging.
- **Media & AI Proxy**: Data-URL clinical photos are persisted to disk (`server/uploads/`) and served via `/api/media/:id`; live oral image screening calls `/api/ai/analyze`. A configured `GEMINI_API_KEY` is required for a report; if analysis is unavailable, the application reports an error instead of generating an offline assessment.
- **Production Single-Server Hosting**: In production (or whenever `dist/` exists), Express serves the REST API under `/api/*` and the compiled Vite SPA from `dist/` on a single port (`PORT`, default `4000`).

## Requirements

- Node.js `>=22.5.0` and npm. The backend uses Node's built-in `node:sqlite`.
- Git (for cloning and updates).

## Local setup

1. Copy the environment template:

   ```powershell
   Copy-Item .env.example .env
   ```

   On macOS/Linux, use `cp .env.example .env`.
2. Set the server-only values described below. Keep `.env` out of source control.
3. Install dependencies:

   ```sh
   npm install
   ```
4. Start the API server in one terminal:

   ```sh
   npm run server
   ```
5. Start Vite in another terminal:

   ```sh
   npm run dev
   ```
6. Open `http://localhost:5173`. Vite proxies `/api` requests to `http://localhost:4000`.

The backend serves the compiled frontend from `dist/` when a production build exists. `GET /api/health` is the health-check endpoint.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `PORT` | Express listening port; defaults to `4000`. |
| `AUTH_SECRET` | Strong, private signing secret for server sessions. Set a unique secret in every deployed environment. |
| `GEMINI_API_KEY` | Optional server-side key for Gemini-powered chat and oral-image analysis. It is never required by frontend code. |
| `DB_PATH` | SQLite database file path; defaults to `server/data/aarogya.db`. |
| `UPLOADS_DIR` | Uploaded-media directory; defaults to `server/uploads`. |
| `ALLOWED_ORIGINS` | Optional comma-separated CORS origin allowlist. Localhost is allowed for development. |
| `ENABLE_DEMO_MODE` | Set to `true` only when demo sessions should be enabled in production. |
| `NODE_ENV` | Set to `production` for deployment. |
| `VITE_API_URL` | Optional API origin used by the browser build when frontend and API are hosted separately. Do not put secrets here. |

Without a Gemini key, AI-assisted image analysis reports an error rather than synthesizing a screening result.

### Experimental dataset-model integration

`POST /api/research/oral-model/analyze` is an opt-in adapter for a separately hosted experimental model. It only accepts an image and returns opaque research predictions with a mandatory **not for clinical use** disclaimer. It neither writes a patient record nor supplies a classification, risk score, referral, or production screening result. Enable it only with `EXPERIMENTAL_MODEL_ENABLED=true` and an HTTPS `EXPERIMENTAL_MODEL_URL` (localhost HTTP is accepted for development). Validate any trained model on a held-out, consented, de-identified dataset with clinical oversight before considering a production clinical workflow.

## Authentication API

All routes below are mounted under `/api`. These examples describe request shapes only; they are not intended to submit clinical data.

### Employee login

```http
POST /api/auth/login
Content-Type: application/json

{"designation":"phc_officer","username":"<username>","password":"<password>","rememberMe":false}
```

The successful response contains a `token`, `user`, and `viewMode`. Send the returned token as `Authorization: Bearer <token>` to authenticated endpoints.

### First-login password setup and password changes

```http
POST /api/auth/complete-first-login
Content-Type: application/json

{"username":"<username>","currentPassword":"<temporary-password>","newPassword":"<new-password>","rememberMe":false}
```

```http
POST /api/auth/change-password
Authorization: Bearer <token>
Content-Type: application/json

{"currentPassword":"<current-password>","newPassword":"<new-password>"}
```

### Password recovery

```http
POST /api/auth/forgot-password/request
Content-Type: application/json

{"identifier":"<employee-username-or-email>"}
```

```http
POST /api/auth/forgot-password/verify
Content-Type: application/json

{"identifier":"<employee-username-or-email>","otp":"<six-digit-code>","newPassword":"<new-password>"}
```

The current implementation returns an in-app `demoOtp`; production email delivery is not configured.

### Citizen OTP and session routes

```http
POST /api/citizen/request-otp
Content-Type: application/json

{"isOtpMode":true,"email":"<registered-email>"}
```

For registration, send `isOtpMode:false` and include `name`, `phone`, and optional `mandal`. Complete either flow with:

```http
POST /api/citizen/verify-otp
Content-Type: application/json

{"email":"<email>","otp":"<six-digit-code>"}
```

Other session routes are `GET /api/auth/session` (requires a bearer token), `POST /api/auth/logout`, and `POST /api/auth/demo-session` (requires the `x-demo-mode: true` header; disabled in production unless `ENABLE_DEMO_MODE=true`). Demo tokens are rejected by protected production-data routes.

## Other API route groups

All clinical routes require a verified bearer-token session, with role restrictions on applicable workflow routes.

- Patient records: `GET/POST /api/patients`, `GET /api/patients/:id`, and `POST /api/patients/:id/{screening,referrals,specialist-review,notes,appointments,navigation}`.
- Clinical workflow: `/api/workflow/notifications`, `/followups`, `/lab-orders`, `/feedback`, `/prescriptions`, `/documents`, `/questionnaires`, `/schedules`, `/anm/*`, `/inventory/*`, `/district/*`, and `/settings`. Methods and role requirements are defined in `server/routes/workflowRoutes.js`.
- Teleconsultation: `/api/calls/*`.
- Administration: `/api/admin/*` and `/api/fleet/*`.
- Media and AI: `POST /api/media/upload`, `GET /api/media/:id`, `POST /api/ai/analyze`, and `/api/ai/chat`.

## Development and verification commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server. |
| `npm run server` | Start the Express API server. |
| `npm test` | Run Vitest and React Testing Library tests. Network/API calls are mocked. |
| `npm run test:coverage` | Run the tests and report V8 coverage. |
| `npm run build` | Create the production frontend bundle in `dist/`. |
| `npm run preview` | Preview the built frontend. |
| `npm start` | Start Express, which serves `dist/` when present. |

There is no lint script configured in `package.json`.

## Demo and offline-mode warnings

- Demo mode uses synthetic sample records stored separately in the browser and does not read or write production clinical endpoints. **Do not enter real patient information while using demo mode.**
- Diagnostic Centre demo accounts (development only):

  | Role | Username | Password |
  | --- | --- | --- |
  | Laboratory staff | `lab.center.paderu.lakshmi` | `Lab@2026!` |
  | Authorized pathologist | `lab.pathologist.paderu.ananya` | `Path@2026!` |

  These accounts are seeded only outside production. Diagnostic Centre demo records are fictional, remain in browser local storage, and are not saved to the backend. Laboratory staff can submit reports; only the pathologist can verify/finalize reports or confirm critical results.
- A real dashboard is not shown until its session is verified by the server. If verification fails or the server cannot be reached, the user is logged out and clinical reads and writes are blocked.
- When a previously verified session loses connectivity, queued actions remain on that browser and are retried with backoff when it reconnects. The dashboard reports pending, synced, or failed queue state. Do not rely on offline queueing for urgent care or time-sensitive actions.
- Automated tests use mocked API responses and do not call healthcare providers or submit patient data.

## Private Docker trial

Use fictional records and sample photos only. This build displays test codes, enables demo access, and runs one API writer with SQLite and uploads in the Compose volume `aarogya-trial_records`. It has no cloud persistence or AI provider key. A real Aadhaar card cannot be used. Citizen registration offers a fictional field preview. Use a dedicated browser profile to isolate browser-side records.

```powershell
# Generate once on a new machine. Keep this file private.
node -e "require('fs').writeFileSync('.env.trial.local','TRIAL_AUTH_SECRET='+require('crypto').randomBytes(40).toString('hex')+'\n',{flag:'wx'})"
docker compose --env-file .env.trial.local -f compose.trial.yaml up -d --build --wait
node server/trial.check.mjs
# Stop while preserving the trial volume
docker compose --env-file .env.trial.local -f compose.trial.yaml stop
```

Open http://127.0.0.1:4187 while running. The smoke test creates one fictional account per run. Keep this port on loopback, including on a future KVM 2 host. Check free memory, disk, existing ports and Compose project names before moving. Generate a new secret there and use SSH forwarding for private evaluation. Keep existing projects, proxy settings and volumes separate.

### Local release rehearsal

From the project root, run each command only if the preceding one succeeded. Builds may download packages. The disposable tests run offline, without mounts, real credentials or a published port.

```powershell
docker build --target checks -t aarogya-local-checks .
docker run --rm --network none --cpus 2 --memory 2g aarogya-local-checks
docker build -t aarogya-local-release .
docker run --rm --network none --cpus 0.75 --memory 768m aarogya-local-release node server/release.check.mjs
```

The release check creates one fictional doctor in memory. A pass requires unconfigured OTP, Aadhaar and AI to return unavailable. Replace these expectations with provider sandbox tests when integrations are connected. The concurrency check reads an empty patient list. Repeat with representative synthetic records, uploads, concurrent updates and offline resubmissions before estimating capacity.

### Before public access

- Use a fresh production database and storage with no trial accounts or snapshots. Set a random AUTH_SECRET of at least 32 characters and explicit ALLOWED_ORIGINS. Leave SYNTHETIC_TRIAL and ENABLE_DEMO_MODE off. Existing seeds are not removed automatically. Provision staff separately. Production citizen OTP and password recovery return 503 until a delivery service replaces the demo flow.
- Integrate an approved Aadhaar provider and implement server-side assertion validation, replay protection and verified account linking before enabling the adapter. Keep manual enrollment. Confirm scope and retention for any authorized sharing. Never use a QR alone to sign in.
- Audit staff permissions, patient matching by phone/email, sample vitals, offline caches, deletion, consent and clinical oversight. Validate cropped and full photos independently. Keep a human review step.
- Measure peak concurrent writes, upload size, latency, CPU, memory and disk under synthetic load. Test encrypted backup restoration of the database and media together. Before adding API replicas, move transactions to a shared database such as PostgreSQL, images to private object storage and rate limits to a shared store. The existing Supabase snapshot does not coordinate writers.

## Production build and deployment

Build and run the single-server deployment locally:

```sh
npm run build
npm start
```

The server listens on `PORT` (default `4000`), serves the API under `/api`, and serves the SPA from `dist/`. Persist the SQLite database and uploaded files across deployments.

### Render

`render.yaml` defines a Node web service, `npm ci && npm run build`, `node server/index.js`, `/api/health` health checks, generated `AUTH_SECRET`, and a persistent disk for the database and uploads. Add `GEMINI_API_KEY` in the deployment environment only if the AI service is enabled.

### Offline oral screening for research

Use synthetic test records on a protected device. The current small ONNX baseline is unvalidated and cannot determine that a photo shows the mouth. It does not produce a clinical diagnosis, change triage, or sign a review.

1. Use Node 24+ and run `npm ci`. The local `ml/artifacts/oral_screening.onnx` and matching `labels.json` must be available. They are intentionally excluded from Git.
2. Start `node server/researchPreview.js` for an isolated local database. Run `npm run dev -- --host 127.0.0.1` in a second terminal. For a cached app shell use `npm run build:offline` followed by `npm run preview:offline` on port 4173. Keep the browser on the same origin. Development mode serves weights on loopback only. Standard production builds omit restricted weights. Only distribute dist-offline to authorized devices via HTTPS.
3. Visit `/offline-test.html` to run the bundled sample. In the registration form, sign in online first and wait for **Offline model ready**. The initial download includes approximately 15 MB of runtime data. A fresh authenticated login requires connectivity.
4. Confirm photography consent and use **Run on device only** for local inference. The main screening button also switches to the device if the browser is offline. When online it can send the image to the configured server before falling back. Brightness, glare and detail checks are engineering heuristics. The report provides measurements, dictionary references and pending clinician review status. Experimental class labels are omitted from the saved record.
5. Submit the form to save. While disconnected, offline reports and the resized JPEG are queued in IndexedDB with AES-GCM and a browser-held, non-exportable key. This does not protect against a compromised device or malicious same-origin code. Avoid shared profiles and do not clear site data while uploads are pending. The queue is separate from the app shell cache. Other existing app workflows retain their own storage behavior.
6. Reopen or keep the app running online with the original verified account. Check the sync indicator and the patient record under Documents. The app sends the report to its registration API, not to Gemini for reanalysis. Background delivery while the browser is closed is not supported.

Run `node server/offlineScreening.check.js` for isolated API tests and `npm test -- src/test/offlineDevice.test.js src/test/offlineInline.test.jsx src/test/offlineSync.test.jsx` for form, storage and queue tests.

### Supabase database persistence

The normal API uses SQLite and backs up its tables to the primary snapshot in Supabase PostgreSQL. Run one writer per database. Starting a second API against the same project can overwrite newer changes. The research launcher uses its own local SQLite file and disables database sync.

For a separate development project, use the Supabase Connect panel and select the session pooler on port 5432. Set the server-only `SUPABASE_DB_URL` in the ignored `.env` file using a URL-encoded database password. Alternatively set `SUPABASE_DB_TEMPLATE` to the URI with the literal `[YOUR-PASSWORD]` placeholder and `SUPABASE_DB_PASSWORD` to the raw password. The full URL takes precedence. If a custom CA is needed, use the root certificate from Database Settings as `SUPABASE_DB_CA`. Never expose these through Vite.

Run `npm run supabase:check` for a read-only connection and snapshot existence check before starting the server. Back up existing data first. Startup restores an existing primary snapshot into the working database or uploads the initial local database if there is no snapshot. The server role needs permission to create and secure the snapshot table. Verify `/api/health` after startup and check the sync timestamp after an authorized change. Run `node --test server/supabasePersistence.check.mjs` for offline checks.

### Supabase Storage for oral photographs

For durable patient-uploaded oral photographs, set `SUPABASE_URL` and a server-only `SUPABASE_SECRET_KEY` (or legacy `SUPABASE_SERVICE_ROLE_KEY`) on the API server. The application creates and uses the private `oral-screening-photos` bucket by default; change it with `SUPABASE_STORAGE_BUCKET` if needed. The secret key must never be added to Vite environment variables or committed to the repository. Images remain private and are served to the application through the authenticated `/api/media/:id` route.

### Docker

```sh
docker build -t aarogya-drishti .
docker run -p 4000:4000 \
  -e AUTH_SECRET="<strong-random-secret>" \
  -e GEMINI_API_KEY="<optional-server-key>" \
  -v aarogya_data:/app/server/data \
  -v aarogya_uploads:/app/server/uploads \
  aarogya-drishti
```

Never commit secrets or real patient records. A visual AI screening result is not a diagnosis and must be reviewed by a qualified clinician.

## MedGemma 2 E4B research camera (Windows)

Use a trusted single-user workstation. The camera runs separately from patient screening.
Its unauthenticated loopback API is accessible to other local programs. Never expose it
on a LAN or through a tunnel. Only use authorized, de-identified test images.
The camera redraws frames to drop file metadata. Check visible identifiers yourself.

For a fresh installation, run from the project root with Python 3.11.

```powershell
python -m venv .medgemma
.\.medgemma\Scripts\python.exe -m pip install -r ml/requirements-medgemma.txt
```

For Windows CPU inference, obtain access to the [LiteRT E4B repository](https://huggingface.co/litert-community/medgemma-2-e4b-it-litert-lm)
and save the standard `medgemma-2-e4b-it.litertlm` bundle under
`%LOCALAPPDATA%\AarogyaDrishti\`. Run `npm run medgemma`. This bundle takes priority
and works offline without a Hugging Face token. Leave the browser open during generation.
To test the capture path without a webcam, choose a de-identified image, select
**Replay as test camera**, then **Capture frame**. Review and confirm the captured frame
before submitting. This replays a still image through a browser video stream.

For the optional full Transformers backend, obtain access through [Google's gated repository](https://huggingface.co/google/medgemma-2-E4B-it).
Set `$env:MEDGEMMA_BACKEND = 'transformers'` before starting to override LiteRT.
Enter a read token privately at the CLI prompt. Keep credentials outside the project.
Download once before starting the server. If already running, stop the existing instance first.

```powershell
.\.medgemma\Scripts\hf.exe auth login
.\.medgemma\Scripts\hf.exe download google/medgemma-2-E4B-it
npm run medgemma
```

Open http://127.0.0.1:8765/ in Chrome or follow the development login page link.
Wait for Ready. Allow camera access, capture a frame or choose an image, review
and confirm the frame, then select Analyze locally. Clear & stop discards the preview.
It cannot interrupt generation already running on the server. Ctrl+C stops a foreground server.
Transformers reads a complete checkpoint under `%LOCALAPPDATA%\AarogyaDrishti\medgemma-2-E4B-it\`
or the local Hugging Face cache. No cloud inference fallback.
A live preview is supported. Generation is one frame per request and CPU latency may be high.
Test timing and compare descriptions against expert review before drawing conclusions.
The sentence filter only catches some clinical language. A description may contain
mistakes or omit important features. Keep outputs out of clinical decisions and records.

## On-device MedGemma research preview

Open **On-device MedGemma** from the sign-in page or visit `/medgemma.html`. This separate research page uses LiteRT-LM 0.21.0 and WebGPU in the current browser. It does not use the Python camera server, cloud inference, credentials, patient records or the registration sync queue. It requests a short description of lighting, focus, colors and anatomy. The text filter is heuristic. Never use the results for clinical decisions.

1. Serve a production build from the origin root over HTTPS, or test on localhost with `npm.cmd run build` and `npm.cmd run preview -- --host 127.0.0.1 --port 4186 --strictPort`. The offline build also includes the page. Development mode needs a live Vite server. Serve the versioned LiteRT JavaScript and WASM files as JavaScript and application/wasm.
2. Use a WebGPU-capable device. Google recommends 12 GB or more of shared RAM. Actual available GPU memory, driver support and browser limits matter. See [Google's MedGemma 2 guide](https://developers.google.com/edge/litert-lm/models/medgemma-2).
3. Use an authorized copy of [the standard MedGemma 2 E4B bundle](https://huggingface.co/litert-community/medgemma-2-e4b-it-litert-lm). The current importer expects 4,692,606,976 bytes and the LITERTLM header. This checks format and size only. On Windows the desktop version may already have the file under `%LOCALAPPDATA%\AarogyaDrishti\`. No model weights ship in the site.
4. Choose the file and select **Import on this device** while online. Allow at least 4.85 GB of browser storage beyond the original download. The site stores the model in the origin private file system and caches the runtime separately. Site data is scoped to a browser profile and exact origin, including the port. Clearing or evicting site data requires setup again.
5. Select **Load model**, then **Check sample**. Close the tab, disconnect and reopen the same address. Repeat both steps before relying on offline access. After site or runtime updates repeat the check online first. Use authorized de-identified photos only. Re-encoding removes metadata but cannot remove information visible in pixels.
6. **Clear photo and result** clears the displayed photo and text. Close the tab to release the GPU. **Remove browser copy** removes this origin's stored weights and runtime, leaving the source file intact.

### MedGemma inside the screening form

In patient registration, ANM enrollment or clinical intake, choose **Run on device only**. After the quality check, the local draft appears even if WebGPU or MedGemma is unavailable. **Device setup** opens the importer in another tab. Import the model on the same site and browser profile, close the setup tab and choose **Recheck device** in the form.

For a permitted, de-identified research image, confirm research permission and select **Describe with MedGemma**. Samples skip this permission checkbox. This optional step never calls Gemini. The separate online screening action can send a photo to the configured service. Saving the registration still stores the original screening data and photo according to the normal sync workflow. The generated description is temporary and excluded from clinical records, routing and synchronization.

The inline version limits the longest image side to 512 pixels and generation to 24 tokens at a 280-token vision budget. It reuses loaded weights for two idle minutes with a fresh conversation per request. The initial GPU load can still take minutes. Cancel, withdraw permission or retake to discard an in-progress description.
