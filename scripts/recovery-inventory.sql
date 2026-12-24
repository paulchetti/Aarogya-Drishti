-- Run in psql with -v archive_key='archive:...' on an unchunked recovery point.
-- Counts legacy disk references only, not recoverable files. Never return identifiers,
-- credentials, photo bytes, patient rows or filenames. Dates are upload dates
-- in India, which can be later than when the device captured an image.
-- No rows means the expected snapshot or legacy paths could not be found.
WITH legacy AS (
  SELECT item->>'filename' AS filename, item->>'mime_type' AS mime
  FROM public.app_state_snapshots AS s
  CROSS JOIN LATERAL jsonb_array_elements(s.state->'media_files') AS item
  WHERE s.snapshot_key = :'archive_key'
    AND s.snapshot_key LIKE 'archive:%'
    AND item->>'file_path' NOT LIKE '%://%'
)
SELECT
  (to_timestamp(substring(filename FROM '^MED-([0-9]{13})-')::bigint / 1000.0)
     AT TIME ZONE 'Asia/Kolkata')::date AS upload_day_ist,
  CASE WHEN mime IN ('image/jpeg','image/png','image/webp','image/gif')
       THEN mime ELSE 'other' END AS type,
  count(*) AS original_references
FROM legacy
GROUP BY 1,2 ORDER BY 1,2;
