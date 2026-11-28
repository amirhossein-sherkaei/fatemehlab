CREATE TABLE IF NOT EXISTS article_quality_checks (
  article_id UUID PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
  content_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'clean', 'auto_fixed', 'needs_review', 'failed')),
  score INTEGER NULL CHECK (score IS NULL OR (score >= 0 AND score <= 100)),
  issues JSONB NOT NULL DEFAULT '[]'::jsonb,
  summary TEXT NULL,
  original_content TEXT NULL,
  corrected_content TEXT NULL,
  checked_at TIMESTAMPTZ NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS article_quality_status_updated_idx
  ON article_quality_checks (status, updated_at DESC);
