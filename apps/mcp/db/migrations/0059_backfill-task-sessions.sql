-- The queue recorded worker_run from T3's launch result on this exact task run.
-- Older records without both T3 IDs cannot be recovered from this source.
WITH launches AS (
  SELECT id, split_part(worker_run, '/', 1) AS environment_id,
             split_part(worker_run, '/', 2) AS thread_id
  FROM runs
  WHERE session IS NULL AND worker_run ~ '^[a-zA-Z0-9_:-]+/[a-zA-Z0-9_:-]+$'
)
UPDATE runs
SET session = jsonb_build_object(
  'environmentId', launches.environment_id,
  'threadId', launches.thread_id,
  'machine', launches.environment_id,
  'url', 'https://app.t3.codes/threads/' ||
    replace(launches.environment_id, ':', '%3A') || '/' ||
    replace(launches.thread_id, ':', '%3A')
)
FROM launches
WHERE runs.id = launches.id AND runs.session IS NULL;
