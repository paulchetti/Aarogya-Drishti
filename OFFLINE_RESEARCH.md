# Offline research build

The default production build installs the main portal at / and caches its static shell only. Login and session verification still require the server. API responses and patient photos are outside the service worker cache. Production excludes experimental model weights and the separate test page. The offline build below is for private research on a separate origin.

From the repository root run `npm.cmd run build:offline` with the local ONNX file and labels in ml/artifacts. Then use `npm.cmd run preview:offline` for localhost testing only. Open http://127.0.0.1:4173/offline-test.html.

For multiple devices host the compiled files at the root of a dedicated HTTPS origin. The standard build excludes the research model. Keep the service worker and HTML revalidatable, serve .wasm as application/wasm, and do not rewrite missing files to HTML. Distribute only if model and sample redistribution rights are confirmed. Browser-delivered weights are downloadable. Never include raw data, annotations, environment files or the training directory.

1. On each device visit /offline-test.html online and wait for the offline files and local inference confirmation. A loaded tab alone is insufficient.
2. Install from the browser if supported. Launch the installed app online once and verify in that storage context. Otherwise bookmark the page.
3. Close the app, enable airplane mode, reopen and run the sample. Check that local inference completes and the print view excludes the experimental output.
4. Try a de-identified image in Local research review. Confirm oral content, trace a polygon with three or more points, add coded reviewer entries, and export JSON. The file contains sensitive information. Keep it in approved storage. No server login, MedGemma or remote analysis is involved on that page.
5. Reconnect for updates. Close old tabs and reopen. Repeat verification after updates or storage cleanup. If a check fails, do not rely on offline access. This workflow does not supply offline authentication, teleconsultations or cloud synchronization.

## Dataset and training

Run `python ml/audit.py` to generate data/oral-screening/processed/audit.html. A failing audit returns exit code 1. To merge adjudicated annotations, pass `--annotations DIRECTORY` containing a single exported JSON per image. This creates candidate.csv once without overwriting prior reviews. Match images by content hash. Never place identifiable data in Git or browser-hosted folders.

Review the candidate in secure storage. Use real pseudonymous patient codes across visits. Assign all images of one patient to exactly one of train, valid, test, or exclude them. Preserve a separate external cohort. For each active record verify consent, provenance, label evidence and independent reviewer approval. Record approved=yes only after verification. Save a reviewed.csv in the processed directory. The approval field is a manual attestation, not authentication. The audit checks exact duplicates, not visually similar images or authenticity of codes.

Run `python ml/train.py --manifest data/oral-screening/processed/reviewed.csv --backbone mobilenet` or open ml/field_training.ipynb in an authorized environment. The baseline and efficientnet backbones are also available. Pretrained weights require an initial download. Do not tune against the test set. Candidate exports remain separate from the deployed model. Version 2 annotations include normalized polygon points. Never convert older bounding boxes into reference masks. External validation, calibration, clinical approval and device testing are required before clinical use.


## Vision pipeline

The main registration screen and local research page share the quality gate, oral verification, region measurement and classifier. The sample is a known oral input. With no gate weights, a reviewer must explicitly confirm oral content to run inference on other images. Without confirmation the main screen can still save an intake and quality draft. No model label is added to a patient record. The image classifier uses the full image, as trained. An outline measures the fraction of the resized frame and mean uncalibrated RGB only. A recorded anatomical site is a manual entry. On the research page only, simulated intake uses the dictionary rules independently of experimental predictions. The clinical differential and biopsy fields are manual.

For a reviewed gate CSV use image_path,sha256,patient_id,approved,split,oral (0 for non-oral and 1 for oral). Include both groups in every independent split. For mapping, use the audited version 2 candidate CSV with reviewed oral=1, site ID, outline JSON, label and feature0 through feature5 (0 or 1 in order of white area, red area, ulceration, raised tissue, irregular surface, visible bleeding). Normal controls use empty outlines. Reject unassessed labels instead of filling them with negative values. Use clinically adjudicated boundaries, consistent EXIF orientation and one patient per split across all models.

Run from the project root using the Python dependencies in ml/requirements.txt.

    python ml/check_vision.py
    python ml/train_vision.py gate path/to/gate.csv
    python ml/train_vision.py mapper path/to/reviewed.csv
    npm.cmd run build:offline

The check uses synthetic tensors and discards temporary networks. Training writes separate research candidates to ml/artifacts/candidates. Training does not promote models. For controlled evaluation only, the build discovers gate.onnx and mapper.onnx in ml/artifacts alongside the four-class classifier. Gate order is non-oral, oral. Mapper site order follows dictionary.sub_sites. All inputs are RGB 128 x 128, ImageNet normalization. The gate abstains below 0.9 softmax, location below 0.8 and classifier below 0.7. Features use 0.8 sigmoid and mask uses 0.5. These are experimental display cutoffs, not calibrated probabilities or clinical thresholds. No automated differential, biopsy selection or patient routing is enabled.

## Field use after online verification

Use a private, approved device and synthetic data for testing. Load the portal online first and keep the verified session open for registration. While disconnected, the returning-patient lookup checks the current account's cached records only. An unmatched search cannot rule out an existing registration. The dashboard warns when the browser reports a lost connection. Chat uses built-in workflow guidance while offline.

New registrations with or without screening photos use encrypted IndexedDB staging. Keep site data intact. Reconnect with the original verified account and check the directory after sync. The server uses the same submission ID on automatic retries. A manual resubmission creates a new ID. Failed uploads require review. Existing patient directory caches and other clinical action queues can still contain plaintext.

### Read-only summary after reopening

1. In Patient Medical Records, expand Offline summary for a single patient and select Save encrypted summary. Record the generated code separately in approved secure storage. The application does not retain a recoverable copy of the code.
2. Reopen the cached login page on the same browser profile in airplane mode. Select Open offline patient summary and enter the code. Anyone with this code and access to that profile can read the copy even after logout. It cannot be revoked remotely.
3. Confirm the saved timestamp, patient identity and up to ten timeline entries. No photos or full clinical notes are included. The view locks when hidden or after two minutes. Use Delete offline copy when done.
4. The app enforces a 24-hour lifetime using device time and cleans expired copies on login page mount. This is not guaranteed physical deletion at expiry. A fresh portal session still needs online authentication.
