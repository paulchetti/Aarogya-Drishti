# Oral screening rehearsal · 25 December 2026

Use bundled photos, fictional records and a non-person camera target only. Keep the trial on local Docker. Record the operator, device, browser, time and pass or fail for each step. Keep identifiers and photographs out of the test log.

Run from the project folder if the trial is stopped.

```powershell
docker compose --env-file .env.trial.local -f compose.trial.yaml up -d --wait
```

| Check | Expected result | Result / notes |
|---|---|---|
| Open http://127.0.0.1:4187/scan-check and run the buccal sample | Full frame dimensions appear. No reported patch is inferred. | |
| Select White patch and run again | Old result disappears. Scan references includes Persistent sores or patches from NIDCR. | |
| Choose Zoom and select area, adjust zoom and position, then Use selected area | A cropped preview replaces the full preview. The old report clears. | |
| Rerun | Smaller dimensions or a retake warning. A rejected frame must have no report. | |
| Restore full photo and rerun | Original dimensions return without recapture. | |
| Switch report to Telugu and reset | Check the reference heading and translation status. Reset clears the report and symptoms. | |
| In both oral screening forms at http://127.0.0.1:4187/ repeat capture, crop and restore | Full photo selected appears first. Changing the selection clears prior analysis and outline. Confirm the new view before analysis. | |
| Camera check at http://127.0.0.1:4187/camera-check | On Android via USB use Check Android Camera.ps1. Test rear camera, move selection, restore and discard. Disconnect with -Disconnect. | |

Stop if a stale result remains, a crop is mismatched or unexpected data leaves the trial. The full frame is retained for restoring during editing. Do not assume both images are archived. References explain intake topics or draft terms. Review them separately from image quality. This exercise cannot establish clinical accuracy. Live provider and hospital validation are outside this rehearsal.

Stop with `docker compose --env-file .env.trial.local -f compose.trial.yaml stop`.
