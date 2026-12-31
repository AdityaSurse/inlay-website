-- Private co-founder dashboard schema.
-- Safe to run twice; does not alter public.enquiries.

CREATE SCHEMA IF NOT EXISTS dashboard;

CREATE TABLE IF NOT EXISTS dashboard.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  role_title text NOT NULL,
  password_hash text NOT NULL,
  must_change_password boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS dashboard_users_email_lower_uidx
  ON dashboard.users (lower(email));

CREATE TABLE IF NOT EXISTS dashboard.sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES dashboard.users (id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS dashboard_sessions_user_id_idx
  ON dashboard.sessions (user_id);

CREATE INDEX IF NOT EXISTS dashboard_sessions_expires_at_idx
  ON dashboard.sessions (expires_at);

CREATE TABLE IF NOT EXISTS dashboard.login_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email_hash text NOT NULL,
  ip_hash text NOT NULL,
  succeeded boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dashboard_login_attempts_ip_created_idx
  ON dashboard.login_attempts (ip_hash, created_at);

CREATE INDEX IF NOT EXISTS dashboard_login_attempts_email_created_idx
  ON dashboard.login_attempts (email_hash, created_at);

CREATE INDEX IF NOT EXISTS dashboard_login_attempts_created_at_idx
  ON dashboard.login_attempts (created_at);

CREATE TABLE IF NOT EXISTS dashboard.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_name text NOT NULL,
  contact_person text,
  phone text,
  email text,
  source text,
  stage text NOT NULL DEFAULT 'new'
    CHECK (stage IN ('new', 'contacted', 'meeting', 'quote_sent', 'won', 'lost')),
  owner_id uuid REFERENCES dashboard.users (id) ON DELETE SET NULL,
  next_follow_up date,
  notes text,
  enquiry_id uuid UNIQUE REFERENCES public.enquiries (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);

CREATE INDEX IF NOT EXISTS dashboard_clients_stage_list_idx
  ON dashboard.clients (stage, archived_at, created_at DESC);

CREATE INDEX IF NOT EXISTS dashboard_clients_owner_idx
  ON dashboard.clients (owner_id, archived_at);

CREATE INDEX IF NOT EXISTS dashboard_clients_next_follow_up_idx
  ON dashboard.clients (next_follow_up)
  WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS dashboard.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES dashboard.clients (id) ON DELETE RESTRICT,
  name text NOT NULL,
  owner_id uuid REFERENCES dashboard.users (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'active', 'waiting', 'done', 'cancelled')),
  start_date date,
  deadline date,
  price_inr numeric(12,2)
    CHECK (price_inr IS NULL OR price_inr >= 0),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);

CREATE INDEX IF NOT EXISTS dashboard_projects_client_idx
  ON dashboard.projects (client_id, archived_at);

CREATE INDEX IF NOT EXISTS dashboard_projects_status_deadline_idx
  ON dashboard.projects (status, archived_at, deadline);

CREATE INDEX IF NOT EXISTS dashboard_projects_owner_idx
  ON dashboard.projects (owner_id, archived_at);

CREATE TABLE IF NOT EXISTS dashboard.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  owner_id uuid REFERENCES dashboard.users (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'todo'
    CHECK (status IN ('todo', 'doing', 'done')),
  priority text NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high')),
  due_date date,
  client_id uuid REFERENCES dashboard.clients (id) ON DELETE SET NULL,
  project_id uuid REFERENCES dashboard.projects (id) ON DELETE SET NULL,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  archived_at timestamptz
);

CREATE INDEX IF NOT EXISTS dashboard_tasks_board_idx
  ON dashboard.tasks (status, archived_at, position);

CREATE INDEX IF NOT EXISTS dashboard_tasks_owner_idx
  ON dashboard.tasks (owner_id, archived_at, status);

CREATE INDEX IF NOT EXISTS dashboard_tasks_project_idx
  ON dashboard.tasks (project_id, archived_at);

CREATE INDEX IF NOT EXISTS dashboard_tasks_due_date_idx
  ON dashboard.tasks (due_date)
  WHERE archived_at IS NULL AND status <> 'done';

CREATE TABLE IF NOT EXISTS dashboard.meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  CHECK (ends_at > starts_at),
  place text,
  meet_link text,
  client_id uuid REFERENCES dashboard.clients (id) ON DELETE SET NULL,
  notes text,
  decisions text,
  created_by uuid REFERENCES dashboard.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);

CREATE INDEX IF NOT EXISTS dashboard_meetings_starts_at_idx
  ON dashboard.meetings (starts_at, archived_at);

CREATE INDEX IF NOT EXISTS dashboard_meetings_client_idx
  ON dashboard.meetings (client_id, archived_at);

CREATE TABLE IF NOT EXISTS dashboard.meeting_people (
  meeting_id uuid NOT NULL REFERENCES dashboard.meetings (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES dashboard.users (id) ON DELETE CASCADE,
  PRIMARY KEY (meeting_id, user_id)
);

CREATE INDEX IF NOT EXISTS dashboard_meeting_people_user_idx
  ON dashboard.meeting_people (user_id, meeting_id);

CREATE TABLE IF NOT EXISTS dashboard.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  direction text NOT NULL
    CHECK (direction IN ('income', 'expense')),
  client_id uuid REFERENCES dashboard.clients (id) ON DELETE SET NULL,
  project_id uuid REFERENCES dashboard.projects (id) ON DELETE SET NULL,
  amount_inr numeric(12,2) NOT NULL
    CHECK (amount_inr >= 0),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'paid', 'cancelled')),
  due_date date,
  paid_date date,
  category text,
  reference text,
  notes text,
  created_by uuid REFERENCES dashboard.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);

CREATE INDEX IF NOT EXISTS dashboard_payments_status_due_idx
  ON dashboard.payments (status, archived_at, due_date);

CREATE INDEX IF NOT EXISTS dashboard_payments_cashflow_idx
  ON dashboard.payments (direction, status, paid_date)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS dashboard_payments_client_idx
  ON dashboard.payments (client_id, archived_at);

CREATE INDEX IF NOT EXISTS dashboard_payments_project_idx
  ON dashboard.payments (project_id, archived_at);

CREATE INDEX IF NOT EXISTS dashboard_payments_created_at_idx
  ON dashboard.payments (created_at DESC);

CREATE TABLE IF NOT EXISTS dashboard.activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES dashboard.users (id) ON DELETE SET NULL,
  action text NOT NULL,
  record_type text NOT NULL,
  record_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS dashboard_activity_created_at_idx
  ON dashboard.activity (created_at DESC);

CREATE INDEX IF NOT EXISTS dashboard_activity_record_idx
  ON dashboard.activity (record_type, record_id, created_at DESC);

CREATE INDEX IF NOT EXISTS dashboard_activity_user_idx
  ON dashboard.activity (user_id, created_at DESC);
