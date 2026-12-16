ALTER TABLE public.time_entries ADD COLUMN continuous_work_started_at timestamptz;
UPDATE public.time_entries
SET continuous_work_started_at = CASE
  WHEN COALESCE(break_seconds, 0) > 0 THEN now()
  ELSE started_at
END
WHERE ended_at IS NULL;