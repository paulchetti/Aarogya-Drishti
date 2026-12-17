# Aarogya Drishti clinical AI workbench

The standalone workbench runs on Node 24.2+ with no package installation. Use synthetic examples only. The main React app also includes a separate development preview.

## Main application preview

From the repository root, run these in three PowerShell terminals using Node 24.2+ and Python with NumPy, Pillow and onnxruntime. The local artifact and labels must be present in ml/artifacts. They are excluded from Git.

```powershell
python ml/research_worker.py
node server/researchPreview.js
npm.cmd run dev -- --host 127.0.0.1 --strictPort
```

Open http://127.0.0.1:5173 and use a server-authenticated employee login. Open PHC registration or ANM enrollment, then expand Clinical AI preview. Run ONNX on bundled sample uses only sample_buccal.jpg and returns raw logits from the local classifier. The separate Run AI Oral Screening button still uses the configured image provider and can transmit an image externally.

For a synthetic review leave the photo empty. Complete and confirm the intake, then submit it for review. Record the short case ID. From a different PHC officer or specialist account load the review queue and approve or reject the research case. The queue is shared across test clinicians. ANMs can read their own submissions. Decisions are final and never trigger referrals. Each snapshot contains the selected fields, server-computed rule results, dictionary version and timestamps. Author and reviewer IDs are recorded separately. There is no patient link.

The launcher uses server/data/core-preview.db, disables database sync and refuses configured Supabase photo storage. Research reviews are disabled in production. Do not treat these scores as clinical findings.

With the Python worker running, use `node server/researchPreview.check.js` for an authenticated in-memory integration check. Run `npm.cmd test -- src/test/clinicalCorePreview.test.jsx src/test/inlineOralScreening.test.jsx` for the React checks.

## Standalone workbench

From the repository root in PowerShell

```powershell
cd .\aarogya-drishti-ai
node --test tests/clinical_ai.test.ts
node src/server/index.ts
```

Open http://127.0.0.1:8787 in a current Chrome or Edge browser. Stop with Ctrl+C. Node may warn about experimental TypeScript stripping for the browser modules. Set PORT to change ports.

## Manual checks

1. Select Routine, Habit, Persistent ulcer and Neck lump in turn. Click Run locally after each selection. Expect LOW, MODERATE, HIGH and URGENT. The simulated BENIGN result does not override RF01 or RF03.
2. Change openingMm to 34 in Routine. Expect RF02. Remove openingMm and expect an input error. Edit the JSON using identifiers from the dictionary explorer. See src/types.ts for vision labels. Omit vision to test intake only.
3. Select తెలుగు and click Draft via API. Check the observation, rule IDs and provider. The score counts demo points before rule overrides. It has no probability interpretation.
4. Search for చుట్ట, gutka and biopsy locally. Expect QA01, QA02 and QA07 first. Ask via API marks the selected card with a star. Treat these as related reading, not personalized answers. Search may return irrelevant results.
5. After loading the page, disconnect the server or simulate offline in browser developer tools. Local buttons still work. Reload requires the server. The core can be imported in Vite from src/triageEngine.ts and src/offlineSearch.ts with the dictionary included in the build. This demo has no service worker.

## API smoke checks

```powershell
$base = 'http://127.0.0.1:8787/api'
Invoke-RestMethod "$base/health"
Invoke-RestMethod "$base/dictionary"
$body = '{"intake":{"site":"cheek","lesion":"normal_mucosa","habits":[],"ulcerDays":0,"openingMm":40,"neckLump":true,"swallowingDifficulty":false},"vision":{"classification":"BENIGN"},"lang":"te"}'
Invoke-RestMethod "$base/triage" -Method Post -ContentType application/json -Body $body
Invoke-RestMethod "$base/analyze" -Method Post -ContentType application/json -Body $body
Invoke-RestMethod "$base/ask" -Method Post -ContentType application/json -Body '{"question":"biopsy","lang":"en"}'
```

## Optional model

Default mode uses only the dictionary. With an existing local Ollama service and model installed, restart the demo in a fresh PowerShell session from this directory.

```powershell
$env:SLM_PROVIDER = 'ollama'
$env:SLM_MODEL = 'qwen2.5:3b'
node src/server/index.ts
```

For llama.cpp use SLM_PROVIDER=llamacpp and SLM_MODEL matching your server. Default base URLs are http://127.0.0.1:11434 and http://127.0.0.1:8080 respectively. SLM_URL overrides the base. Only use trusted local services. Enabling a provider sends questions and retrieved cards or structured findings and matching rules to that server. No authentication is included. Keep the demo loopback-only.

The model can select a retrieved card or prioritize one matched rule. The app renders dictionary text and templated observations. No matched rules, missing services, timeouts and invalid selections use offline_dictionary_fallback. No free-form generated advice is displayed.

## Review before any field use

The sources in oncology_dictionary.json provide background. They do not validate this scoring system. The 14-day inclusive threshold, 35 mm cutoff, weights, tiers, escalation rules and translations are illustrative. The demo does not assess emergencies, missing findings, diagnostic accuracy or referral timelines. Obtain clinician and local language review, document exact guideline passages and versions, validate on representative cases and complete data protection review before considering clinical integration. No ICMR or DMHO endorsement is implied.
