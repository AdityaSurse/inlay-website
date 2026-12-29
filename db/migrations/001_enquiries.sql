CREATE TABLE IF NOT EXISTS enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  name text NOT NULL,
  email text NOT NULL,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'contacted', 'won', 'lost', 'spam')),
  notify_status text NOT NULL DEFAULT 'pending'
    CHECK (notify_status IN ('pending', 'sent', 'failed', 'skipped')),
  environment text NOT NULL
    CHECK (environment IN ('production', 'preview', 'development')),
  ip_hash text NOT NULL
);

CREATE INDEX IF NOT EXISTS enquiries_created_at_idx
  ON enquiries (created_at);

CREATE INDEX IF NOT EXISTS enquiries_ip_hash_created_at_idx
  ON enquiries (ip_hash, created_at);
