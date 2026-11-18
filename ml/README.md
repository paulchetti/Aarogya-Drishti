# Local oral-screening model service

This is a separate service, not part of the browser bundle. It is deliberately opt-in through `AI_PROVIDER=local` or `AI_PROVIDER=hybrid`; the default remains the existing Gemini path.

1. Copy the approved, de-identified Drive data into `data/oral-screening/raw/`.
2. Create the manifest: `python ml/prepare_dataset.py`.
3. Train and evaluate on a clinician-reviewed, patient-level split: `python ml/train.py --epochs 12`. The export is `ml/artifacts/oral_screening.onnx` and its held-out metrics are recorded in `ml/artifacts/metrics.json`. Do not publish a model or turn it on until external validation has measured sensitivity, specificity, calibration, and performance by site/device/demographic group.
4. Deploy an ONNX classifier behind `POST /v1/oral-screening:analyze`; set `LOCAL_MODEL_URL` to that private service.

The Node API rejects a malformed model result and maintains `INDETERMINATE` for unsuitable images. A model response is a screening aid, never a diagnosis.
