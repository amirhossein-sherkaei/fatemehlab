-- FBL_ARTICLE_COVER_AUTOMATION_V17
CREATE TABLE IF NOT EXISTS public.article_cover_generation_jobs (
  article_id UUID PRIMARY KEY REFERENCES public.articles(id) ON DELETE CASCADE,
  source_cover_url TEXT NULL,
  content_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'paused', 'skipped')),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_at TIMESTAMPTZ NULL,
  last_attempt_at TIMESTAMPTZ NULL,
  completed_at TIMESTAMPTZ NULL,
  generated_cover_url TEXT NULL,
  last_error TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS article_cover_jobs_status_next_idx
  ON public.article_cover_generation_jobs (status, next_attempt_at ASC);

CREATE INDEX IF NOT EXISTS article_cover_jobs_locked_idx
  ON public.article_cover_generation_jobs (status, locked_at ASC);
