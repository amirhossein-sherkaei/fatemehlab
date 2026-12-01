-- FATEMEH BEAUTY LAND — Product Experience V15
-- Additive, idempotent migration for one-vote-per-review protection.
-- No existing review/order/customer data is modified or deleted.
CREATE TABLE IF NOT EXISTS public."review_votes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "review_id" uuid NOT NULL REFERENCES public."reviews"("id") ON DELETE CASCADE,
  "voter_hash" text NOT NULL,
  "action" text NOT NULL CHECK ("action" IN ('helpful', 'not-helpful')),
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "review_votes_review_voter_unique"
  ON public."review_votes" ("review_id", "voter_hash");

CREATE INDEX IF NOT EXISTS "review_votes_created_at_idx"
  ON public."review_votes" ("created_at");
