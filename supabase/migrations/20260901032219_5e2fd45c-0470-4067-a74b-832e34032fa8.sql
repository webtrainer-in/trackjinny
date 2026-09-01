ALTER TABLE public.tasks ADD COLUMN completed_at timestamp with time zone;
CREATE INDEX idx_tasks_completed ON public.tasks(completed_at);