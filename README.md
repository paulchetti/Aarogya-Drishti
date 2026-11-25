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

## Production build and deployment

Build and run the single-server deployment locally:

```sh
npm run build
npm start
```

The server listens on `PORT` (default `4000`), serves the API under `/api`, and serves the SPA from `dist/`. Persist the SQLite database and uploaded files across deployments.

### Render

`render.yaml` defines a Node web service, `npm ci && npm run build`, `node server/index.js`, `/api/health` health checks, generated `AUTH_SECRET`, and a persistent disk for the database and uploads. Add `GEMINI_API_KEY` in the deployment environment only if the AI service is enabled.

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
