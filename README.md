# Aarogya Drishti — Rural Oral Oncology & Telehealth Platform

Full-stack web application for tribal primary healthcare screening, oral oncology triage, 3-way teleconsultation, longitudinal EHR continuity, and district/system administration across the ITDA Paderu Agency region.

## Architecture Overview

- **Frontend**: React 18 + Vite (`src/`) with role-based portals (`ANMPortalLayout`, `PHCDashboard`, `SpecialistDashboard`, `DistrictAdminDashboard`, `SystemAdminDashboard`, `CitizenPortalLayout`), bilingual English/Telugu context, offline-first cache & sync queue, and live Gemini Vision oral screening UI.
- **Backend**: Express 5 (`server/index.js`) running on Node.js (`>=22.5.0`) with built-in SQLite (`node:sqlite` `DatabaseSync` at `server/data/aarogya.db`).
- **Authentication & RBAC**: Server-side PBKDF2 password hashing, HMAC-signed Bearer session tokens, forced first-login password change, in-app 6-digit verification code workflows (for employee password recovery and citizen OTP sign-in), and persistent audit logging.
- **Media & AI Proxy**: Data-URL clinical photos are persisted to disk (`server/uploads/`) and served via `/api/media/:id`; live oral image screening calls `/api/ai/analyze`. A configured `GEMINI_API_KEY` is required for a report; if analysis is unavailable, the application reports an error instead of generating an offline assessment.
- **Production Single-Server Hosting**: In production (or whenever `dist/` exists), Express serves the REST API under `/api/*` and the compiled Vite SPA from `dist/` on a single port (`PORT`, default `4000`).

---

## Requirements

- **Node.js `>= 22.5.0`** (uses built-in `node:sqlite` without native `node-gyp` compilation)
- **npm**

---

## Local Development

1. Copy `.env.example` to `.env`; set a server-side `GEMINI_API_KEY` for live conversational AI and image screening:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the Express backend server (port `4000`):
   ```bash
   npm run server
   ```
4. In a second terminal, start the Vite dev server (port `5173`, proxies `/api/*` to `http://localhost:4000`):
   ```bash
   npm run dev
   ```
5. Open http://localhost:5173/ in your browser.

The chatbot works with built-in workflow guidance when no Gemini key is configured. Open-ended answers and conversational follow-ups require `GEMINI_API_KEY` in the backend `.env` file; restart `npm run server` after changing it. Keep the key server-side and do not commit `.env`.

---

## Production Build & Run (Single Process)

```bash
npm run deploy:build
npm start
```

Express starts on `http://localhost:4000` (or `$PORT`), serves `/api/*`, healthchecks at `/api/health`, and serves the built SPA from `dist/`.

---

## Seeded Test Accounts

| Role | Username | Password |
| :--- | :--- | :--- |
| Village Health Worker (ANM) | `anm.paderu.lakshmi` | `Anm@2026!` |
| PHC Medical Officer | `phc.mo.paderu.sandeep` | `Phc@2026!` |
| Oral Oncology Specialist | `spec.onco.oral.ananya` | `Spec@2026!` |
| District Health Officer (DMHO) | `dmho.asr.venkateswara` | `Dmho@2026!` |
| System Administrator | `sysadmin.asr.root` | `Admin@2026!` |

- **Citizen Portal**: Register or sign in on the Patient tab using email/phone (sample linked patient: `apparao.gm@gmail.com`). Verification generates a 6-digit in-app code directly in the UI.
- **Demo Mode**: A toggle on the login screen enables quick portal switching without modifying production auth flows.

---

## Key Backend API Endpoints

- `GET /api/health` — Database status, counts, Gemini key status, uptime
- `POST /api/auth/employee/login`, `/first-login-password`, `/change-password`, `/forgot-password/request`, `/forgot-password/verify`
- `POST /api/auth/citizen/otp/request`, `/otp/verify`
- `GET /api/auth/session`, `POST /api/auth/logout`, `POST /api/auth/demo-session`
- `GET/POST /api/patients`, `GET /api/patients/:id`, `POST /api/patients/:id/screening`, `/referrals`, `/specialist-review`, `/notes`, `/appointments`, `/navigation`
- `GET /api/analytics/district`, `GET/PATCH /api/fleet/vans/:id`
- `GET/POST/DELETE /api/admin/employees*`, `/audit-logs`, `/rotate-keys`, `/edge-nodes*`
- `POST /api/media/upload`, `GET /api/media/:id`, `POST /api/ai/analyze`

---

## Deployment

### Option 1: Render Blueprint (`render.yaml`)

1. Push the repository to GitHub.
2. Create a new **Blueprint** or **Web Service** on Render pointing to the repo (`render.yaml` configures `NODE_VERSION: 22.14.0`, `/api/health`, build/start commands, auto-generated `AUTH_SECRET`, and a persistent disk mounted at `/var/data/aarogya-drishti`).
3. Set `GEMINI_API_KEY` in Render Environment Variables to enable live conversational AI and Gemini image analysis.

AI oral image screening is decision support only, not a medical diagnosis. It can describe visible features but cannot confirm or rule out cancer or assess symptoms, persistence, palpation findings, or histology. A qualified clinician must examine the patient and determine whether further tests are needed. Demo images are not patient records and cannot be saved or referred.

### Option 2: Docker (`Dockerfile`)

```bash
docker build -t aarogya-drishti .
docker run -d \
  -p 4000:4000 \
  -e AUTH_SECRET="change-this-secret" \
  -e GEMINI_API_KEY="your-key-optional" \
  -v aarogya_data:/app/server/data \
  -v aarogya_uploads:/app/server/uploads \
  aarogya-drishti
```
