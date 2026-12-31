-- Safe to run twice (idempotent).
-- Adds ICS sequence tracking to dashboard.meetings and logs meeting email notifications.

ALTER TABLE dashboard.meetings
  ADD COLUMN IF NOT EXISTS sequence integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS dashboard.meeting_emails (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id uuid NOT NULL REFERENCES dashboard.meetings (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES dashboard.users (id) ON DELETE CASCADE,
  email_type text NOT NULL
    CHECK (email_type IN ('invite', 'update', 'cancel')),
  sequence integer NOT NULL DEFAULT 0,
  idempotency_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'failed', 'skipped', 'dry_run')),
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);

CREATE INDEX IF NOT EXISTS dashboard_meeting_emails_meeting_idx
  ON dashboard.meeting_emails (meeting_id, created_at DESC);

CREATE INDEX IF NOT EXISTS dashboard_meeting_emails_daily_idx
  ON dashboard.meeting_emails (created_at, status);
