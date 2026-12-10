-- FATEMEH BEAUTY LAND — SMS AUTOMATION V1
-- Additive only: no order, payment, customer, product, stock or environment data is changed.
BEGIN;

ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_tracking_code text;

CREATE TABLE IF NOT EXISTS sms_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key text NOT NULL UNIQUE,
  event_type text NOT NULL,
  recipient_type text NOT NULL,
  recipient text NOT NULL,
  message_type text NOT NULL DEFAULT 'text',
  message_text text,
  template_id integer,
  template_params jsonb NOT NULL DEFAULT '[]'::jsonb,
  source_type text,
  source_id text,
  status text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 5,
  next_attempt_at timestamp without time zone NOT NULL DEFAULT now(),
  locked_at timestamp without time zone,
  provider_message_id text,
  provider_pack_id text,
  provider_cost text,
  delivery_state integer,
  delivery_checked_at timestamp without time zone,
  last_error text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  sent_at timestamp without time zone,
  created_at timestamp without time zone NOT NULL DEFAULT now(),
  updated_at timestamp without time zone NOT NULL DEFAULT now(),
  CONSTRAINT sms_outbox_recipient_type_check CHECK (recipient_type IN ('admin', 'customer')),
  CONSTRAINT sms_outbox_message_type_check CHECK (message_type IN ('text', 'template')),
  CONSTRAINT sms_outbox_status_check CHECK (status IN ('pending', 'processing', 'retry', 'sent', 'failed', 'blocked', 'unknown')),
  CONSTRAINT sms_outbox_attempts_check CHECK (attempts >= 0 AND max_attempts BETWEEN 1 AND 10)
);

CREATE INDEX IF NOT EXISTS sms_outbox_status_next_idx ON sms_outbox(status, next_attempt_at);
CREATE INDEX IF NOT EXISTS sms_outbox_created_idx ON sms_outbox(created_at DESC);
CREATE INDEX IF NOT EXISTS sms_outbox_event_idx ON sms_outbox(event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS sms_outbox_recipient_idx ON sms_outbox(recipient, created_at DESC);
CREATE INDEX IF NOT EXISTS sms_outbox_provider_message_idx ON sms_outbox(provider_message_id);

COMMIT;
