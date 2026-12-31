# Database schema

Migration files live in `db/migrations/` and are applied once in order with `npm run db:migrate`.
`public.enquiries` is left untouched by all dashboard migrations.

## `public` schema (existing)

- `public.enquiries` — Stores contact form submissions from the public website, notification status, deployment environment, and hashed visitor IPs.
- `public.schema_migrations` — Tracks which SQL migration filenames have already been applied.

## `dashboard` schema (`db/migrations/002_dashboard.sql`)

- `dashboard.users` — Stores the co-founder accounts, role titles, `scrypt` password hashes, first-login flags, and login timestamps.
- `dashboard.sessions` — Stores active login sessions using hashed opaque tokens, last-seen timestamps, and expiry times.
- `dashboard.login_attempts` — Records hashed-email and hashed-IP login attempts to enforce rate limiting and lockout.
- `dashboard.clients` — Tracks leads and clients across stages (`new` to `won`/`lost`), optionally linked one-to-one to a public enquiry.
- `dashboard.projects` — Tracks client projects, owners, status, dates, and agreed price in rupees (`numeric(12,2)`).
- `dashboard.tasks` — Stores Kanban tasks (`todo`, `doing`, `done`), priorities, due dates, positions, and optional client/project links.
- `dashboard.meetings` — Stores scheduled calls and studio meetings with start/end times, place, Meet link, notes, and decisions.
- `dashboard.meeting_people` — Join table linking meetings to the co-founders attending them.
- `dashboard.meeting_emails` — Logs every meeting invite, update, or cancellation email (status, sequence, idempotency key) to prevent duplicate sends and count against the daily Resend limit.
- `dashboard.payments` — Tracks income and expense records in rupees (`pending`, `paid`, `cancelled`); overdue is computed from `due_date`, never stored.
- `dashboard.activity` — Lightweight audit log of who changed which record and when, with no passwords, tokens, or full notes.
