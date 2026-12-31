# Inlay website

Marketing and enquiry website for Inlay, a small studio based in Pune.
The front end is finished and approved; this repository is now adding a minimal serverless backend for the contact form.
Enquiries are validated, saved to Neon Postgres, and emailed to the team via Resend through a single Vercel Function.

> **Status:** All backend phases (1–5) are ready for launch on **`inlay.solutions`**. Security headers are configured in `vercel.json` with CSP in Report-Only mode until live animations are verified. Follow [`docs/launch-checklist.md`](./docs/launch-checklist.md) to go live and [`AGENTS.md`](./AGENTS.md) before changing code.

## Tech stack

| Layer | Technology | Version / detail | Role |
| --- | --- | --- | --- |
| UI framework | React & React DOM | `^19.3.1` | Component rendering and contact form state |
| Language | TypeScript | `^7.1.2` | Type checking (`tsc --noEmit` in build) |
| Bundler | Vite | `^8.4.6` | Dev server, production build, single-file build |
| Styling | Tailwind CSS | `^4.3.5` (`@tailwindcss/vite`) | Layout, theme tokens, responsive design |
| Motion & icons | Framer Motion / Motion, GSAP, Lenis, Lucide React | `^15.0.3`, `^3.15.1`, `^1.3.32`, `^1.96.0` | Animations, smooth scroll, icons |
| Runtime | Node.js | 22 or newer | Local tooling and Vercel Function runtime |
| API | Vercel Function (`api/contact.ts`) | Node.js runtime, TypeScript, Zod (`^4.6.7`) | Handles `POST /api/contact` (validation, security checks, rate limit & persistence) |
| Tests | Vitest | `^5.1.2` | Direct unit tests with a fake database repository |
| Database | Neon Postgres (`@neondatabase/serverless`) | `^1.2.2`, `sin1` / `ap-southeast-1` | Stores enquiries and backs rate-limit & duplicate checks |
| Email | Resend (REST API via `fetch`) | `Idempotency-Key`, 8 s timeout, 80/day cap | Notifies the Inlay team on each new enquiry |
| Hosting (planned) | Vercel | Preview & production deploys | Serves static site, runs API, terminates custom domain |

## Folder structure

Folders marked **Locked front end** must never be modified (see [`AGENTS.md`](./AGENTS.md)). Folders marked **Planned** will be added in later phases.

```text
inlay/
├── AGENTS.md                 # Rules for AI agents working in this repo
├── README.md                 # This file
├── .env.example              # Safe placeholder environment variables
├── .gitignore                # Ignores node_modules, dist, .env*, .vercel
├── package.json              # Existing scripts locked; backend deps/scripts allowed later
├── package-lock.json
├── tsconfig.json             # Existing front-end TypeScript config
│
├── src/                      # 🔒 Locked front end
│   ├── main.tsx              # App entry point
│   ├── App.tsx               # Hash-based page routing (#home, #work, #about, #contact)
│   ├── index.css             # Colours, typography and logo-shaped cut
│   ├── site.config.ts        # Email, city, status line, page links, team names, roles and photos
│   ├── assets/               # Team photos and logo mark
│   ├── lib/
│   │   ├── contact.ts        # Contact form API hook (reads VITE_CONTACT_ENDPOINT) and mailto fallback
│   │   └── utils.ts          # Class-name helper
│   ├── pages/                # Home, Work, About, Contact
│   └── components/
│       ├── site/             # Logo, intro, page chrome, CTA, demos, service drawings (8 files)
│       └── ui/               # 12 components from 21st.dev adapted for Inlay, plus 5 form/card primitives
│
├── reference/                # 🔒 Locked front end
│   ├── inlay-website-preview.html
│   ├── logo/                 # Logo PNG and SVGs
│   └── team-photos/          # Original team headshots
├── index.html                # 🔒 Locked front end
├── vite.config.ts            # 🔒 Locked front end
│
├── api/                      # Backend — public Vercel Function(s)
│   └── contact.ts            # Web Standard POST /api/contact entry point
├── server/                   # Backend — internal helpers (not public URLs)
│   ├── contact-handler.ts    # Request lifecycle, headers, env checks, error mapping and logging
│   ├── contact-validation.ts # Zod schema, origin/content-type checks, 20 KB body reader
│   ├── email.ts              # Resend REST sender, HTML escaping, Asia/Kolkata formatting
│   └── enquiries-repo.ts     # Neon Postgres repository, HMAC-SHA256 IP hashing, atomic limits
├── tests/                    # Backend — Vitest suite
│   └── contact.test.ts       # Tests POST /api/contact with fake DB and fake email sender
├── db/                       # Backend — Postgres schema and SQL migrations
│   └── migrations/
│       └── 001_enquiries.sql # enquiries table + created_at and (ip_hash, created_at) indexes
├── docs/                     # Backend — launch and operations documentation
│   └── launch-checklist.md   # DNS, HTTPS, www redirect, SPF/DKIM/DMARC, tests & rollback
├── scripts/                  # Backend — database, notification and smoke-test scripts
│   ├── db-migrate.ts         # Interactive migration runner (npm run db:migrate)
│   ├── db-cleanup.ts         # Interactive 12-month retention cleanup (npm run db:cleanup)
│   ├── notify-retry.ts       # Interactive retry for failed/skipped emails (npm run notify:retry)
│   └── smoke-test.ts         # Non-destructive live check (npm run smoke -- https://inlay.solutions)
├── tsconfig.api.json         # Backend — TypeScript config for api/, server/, tests/, scripts/
└── vercel.json               # Backend — pins Functions to sin1 and sets security headers
```

### Useful front-end notes

- `src/site.config.ts` holds the public contact email (`adityasurse42@gmail.com`), city (`Pune`), status line, navigation links, and the four co-founders' details.
- Pages use `#home`, `#work`, `#about`, and `#contact` hash links, so static hosting works without rewrite rules.
- `src/components/ui/contact-form.tsx` uses native HTML validation (`required`, `type="email"`). On submit, `src/lib/contact.ts` reads `VITE_CONTACT_ENDPOINT` at build time:
  - **Set:** sends `POST` with JSON `{ name, email, message }`. Any `2xx` response resets the form and displays the success message. Any error keeps what the visitor typed and displays the error message.
  - **Unset:** falls back to opening a pre-filled `mailto:` link for the visitor to send.

## Architecture diagrams

### a. System overview

```mermaid
flowchart LR
    V["Visitor (browser)"]
    W["Inlay Website (Vite + React static site)"]
    A["API (Vercel Function: POST /api/contact)"]
    D["Database (Neon Postgres)"]
    E["Email Service (Resend)"]
    T["Inlay Team Inbox"]

    V -->|"1. Visits site & submits form"| W
    W -->|"2. POST JSON enquiry"| A
    A -->|"3. Check rate limit & save row"| D
    D -->|"4. OK / row id"| A
    A -->|"5. Send notification email"| E
    E -->|"6. Deliver email"| T
    A -->|"7. HTTP 200 or error status"| W
    W -->|"8. Success or error message"| V

    classDef visitor fill:#dbeafe,stroke:#1d4ed8,color:#1e3a8a,stroke-width:2px
    classDef website fill:#ede9fe,stroke:#6d28d9,color:#2e1065,stroke-width:2px
    classDef api fill:#ccfbf1,stroke:#0f766e,color:#134e4a,stroke-width:2px
    classDef db fill:#fef3c7,stroke:#b45309,color:#78350f,stroke-width:2px
    classDef email fill:#ffe4e6,stroke:#be123c,color:#881337,stroke-width:2px
    classDef team fill:#dcfce7,stroke:#15803d,color:#14532d,stroke-width:2px

    class V visitor
    class W website
    class A api
    class D db
    class E email
    class T team
```

**Legend:**
- **Blue:** Visitor using a web browser
- **Purple:** Static Vite + React front end served by Vercel
- **Teal:** Serverless Node.js API function (`api/contact.ts`)
- **Amber:** Neon Postgres database (Vercel Marketplace)
- **Rose:** Resend email API
- **Green:** Inlay team inbox receiving notifications

### b. Life of one enquiry

Every step below happens inside `POST /api/contact`, showing both the happy path and every planned failure path.

```mermaid
flowchart TD
    START["Incoming HTTP request"] --> METHOD{"Method is POST?"}
    METHOD -->|"No"| R405["Reply 405 Method Not Allowed"]
    METHOD -->|"Yes"| CTYPE{"Content-Type is application/json?"}
    CTYPE -->|"No"| R415["Reply 415 Unsupported Media Type"]
    CTYPE -->|"Yes"| SIZE{"Body within size limit?"}
    SIZE -->|"No"| R413["Reply 413 Payload Too Large"]
    SIZE -->|"Yes"| VALID["Validate JSON & fields (name, email, message)"]
    VALID -->|"Invalid"| R400["Reply 400 Bad Request"]
    VALID -->|"Valid"| SPAM["Spam check (honeypot / content rules)"]
    SPAM -->|"Flagged as spam"| DROP["Skip save & email, reply 200 OK silently"]
    SPAM -->|"Clean"| LIMIT["Rate limit check (hashed IP in Postgres)"]
    LIMIT -->|"Exceeded"| R429["Reply 429 Too Many Requests"]
    LIMIT -->|"Allowed"| SAVE["Save enquiry to Neon Postgres"]
    SAVE -->|"DB error"| R500D["Log error, reply 500 Internal Server Error"]
    SAVE -->|"Saved"| NOTIFY["Notify team via Resend"]
    NOTIFY -->|"Email error"| R500E["Log error (row kept), reply 500 Internal Server Error"]
    NOTIFY -->|"Sent"| R200["Reply 200 OK"]

    classDef entry fill:#dbeafe,stroke:#1d4ed8,color:#1e3a8a,stroke-width:2px
    classDef check fill:#ccfbf1,stroke:#0f766e,color:#134e4a,stroke-width:2px
    classDef storage fill:#fef3c7,stroke:#b45309,color:#78350f,stroke-width:2px
    classDef notify fill:#ffe4e6,stroke:#be123c,color:#881337,stroke-width:2px
    classDef ok fill:#dcfce7,stroke:#15803d,color:#14532d,stroke-width:2px
    classDef warn fill:#ffedd5,stroke:#c2410c,color:#7c2d12,stroke-width:2px
    classDef fail fill:#fee2e2,stroke:#b91c1c,color:#7f1d1d,stroke-width:2px

    class START entry
    class METHOD,CTYPE,SIZE,VALID,SPAM,LIMIT check
    class SAVE storage
    class NOTIFY notify
    class R200 ok
    class DROP,R429 warn
    class R405,R415,R413,R400,R500D,R500E fail
```

**Legend:**
- **Blue:** Incoming request entry point
- **Teal:** Request checks (method, content type, size, validation, spam, rate limit)
- **Amber:** Database write in Neon Postgres
- **Rose:** Outbound email call to Resend
- **Orange:** Abuse handling (silently dropped spam or `429` rate limit)
- **Red:** Failure responses (`400`, `405`, `413`, `415`, `500`) — front end keeps typed text and shows error
- **Green:** Successful `200 OK` response — front end resets form and shows success

### c. Deployment

```mermaid
flowchart LR
    LOCAL["Local dev (Vite + Vercel CLI)"]
    GH["GitHub repository (branches & PRs)"]
    PREV["Vercel Preview deployment (PR URL + staging env vars)"]
    PROD["Vercel Production (main branch + prod env vars)"]
    DOMAIN["Custom domain (HTTPS + DNS pointing to Vercel)"]

    LOCAL -->|"git push feature branch"| GH
    GH -->|"Open / update PR"| PREV
    PREV -->|"Review & merge to main"| GH
    GH -->|"Push to main"| PROD
    PROD -->|"Route traffic"| DOMAIN

    classDef local fill:#f1f5f9,stroke:#475569,color:#0f172a,stroke-width:2px
    classDef github fill:#e0f2fe,stroke:#0369a1,color:#0c4a6e,stroke-width:2px
    classDef preview fill:#fef3c7,stroke:#b45309,color:#78350f,stroke-width:2px
    classDef prod fill:#bbf7d0,stroke:#166534,color:#052e16,stroke-width:2px
    classDef domain fill:#f3e8ff,stroke:#7e22ce,color:#3b0764,stroke-width:2px

    class LOCAL local
    class GH github
    class PREV preview
    class PROD prod
    class DOMAIN domain
```

**Legend:**
- **Slate:** Local development on a contributor's machine
- **Sky blue:** GitHub source control and pull requests
- **Amber:** Vercel preview deployment created per pull request
- **Green:** Vercel production deployment built from `main`
- **Violet:** Custom domain mapped to the production Vercel deployment

## API contract: `POST /api/contact`

`api/contact.ts` implements validation, origin, content-type, body-size, HMAC-SHA256 IP hashing, duplicate suppression, atomic rate limiting, Neon Postgres persistence, and awaited Resend notification emails. Responses use `{ "ok": true }` on success and `{ "ok": false, "error": "<short code>" }` on failure, always include `Cache-Control: no-store`, and never add CORS headers. The existing front end (`src/lib/contact.ts`) treats any `2xx` status as success and any non-`2xx` status as failure.

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `name` | `string` | Yes | Trimmed, 1 to 100 chars, no line breaks (`\r`/`\n`) |
| `email` | `string` | Yes | Trimmed, valid email up to 254 chars, no line breaks (`\r`/`\n`) |
| `message` | `string` | Yes | Trimmed, 1 to 5000 chars (line breaks allowed) |
| Body size | bytes | — | Max 20 KB (20,480 real UTF-8 bytes; `Content-Length` is ignored) |
| `Origin` | header | Optional | If present, host must match the request host (`403` otherwise) |
| Rate limit | DB check | — | Max 5 enquiries per `ip_hash` per hour (`429` with `Retry-After`) |
| Duplicates | DB check | — | Same email (case-insensitive) + message within 10 min returns `200` without saving or emailing again |
| Email notify | Resend | — | Saves first, awaits send (8 s timeout, `Idempotency-Key: <id>`), `[TEST]` prefix outside production, max 80/day UTC (excess saved as `skipped`). Email failures mark `notify_status='failed'` and still return `200`. No auto-reply to visitors. |

Implemented error codes: `method_not_allowed` (`405`, with `Allow: POST`), `forbidden_origin` (`403`), `unsupported_media_type` (`415`), `payload_too_large` (`413`), `invalid_json` / `validation_error` (`400`), `rate_limited` (`429`, with `Retry-After`), `internal_error` (`500`).

### Request

```http
POST /api/contact HTTP/1.1
Content-Type: application/json

{
  "name": "Asha Kulkarni",
  "email": "asha@example.com",
  "message": "We would like help redesigning our internal booking tool."
}
```

| Field | Type | Required | Rules (planned) |
| --- | --- | --- | --- |
| `name` | `string` | Yes | Trimmed non-empty string, sensible max length (e.g. 120 chars) |
| `email` | `string` | Yes | Valid email format, sensible max length (e.g. 254 chars) |
| `message` | `string` | Yes | Trimmed non-empty string, sensible max length (e.g. 4000 chars) |

### Responses

#### `200 OK` — Enquiry accepted

```http
POST /api/contact HTTP/1.1
Content-Type: application/json

{
  "name": "Asha Kulkarni",
  "email": "asha@example.com",
  "message": "We would like help redesigning our internal booking tool."
}
```

```json
{
  "ok": true,
  "id": "enq_01JXYZEXAMPLE123456"
}
```

*(Note: when a request is silently flagged as spam, the API may also return `200 OK` without storing or emailing it so automated senders receive no signal.)*

#### `400 Bad Request` — Invalid JSON or failed validation

```http
POST /api/contact HTTP/1.1
Content-Type: application/json

{
  "name": "",
  "email": "not-an-email",
  "message": ""
}
```

```json
{
  "ok": false,
  "error": "Please provide a valid name, email address, and message.",
  "fields": {
    "name": "Name is required.",
    "email": "Enter a valid email address.",
    "message": "Message is required."
  }
}
```

#### `405 Method Not Allowed` — Method other than `POST`

```http
GET /api/contact HTTP/1.1
```

Response header: `Allow: POST`

```json
{
  "ok": false,
  "error": "Method not allowed. Use POST."
}
```

#### `413 Payload Too Large` — Request body exceeds size limit

```http
POST /api/contact HTTP/1.1
Content-Type: application/json

{
  "name": "Asha Kulkarni",
  "email": "asha@example.com",
  "message": "<body larger than the configured byte limit>"
}
```

```json
{
  "ok": false,
  "error": "Request body is too large."
}
```

#### `415 Unsupported Media Type` — Missing or non-JSON `Content-Type`

```http
POST /api/contact HTTP/1.1
Content-Type: text/plain

name=Asha&email=asha@example.com&message=Hello
```

```json
{
  "ok": false,
  "error": "Content-Type must be application/json."
}
```

#### `429 Too Many Requests` — Rate limit exceeded

```http
POST /api/contact HTTP/1.1
Content-Type: application/json

{
  "name": "Asha Kulkarni",
  "email": "asha@example.com",
  "message": "Repeated submission within the rate-limit window."
}
```

Response header: `Retry-After: 600`

```json
{
  "ok": false,
  "error": "Too many messages sent. Please wait and try again."
}
```

#### `500 Internal Server Error` — Database, email, or unexpected server error

```http
POST /api/contact HTTP/1.1
Content-Type: application/json

{
  "name": "Asha Kulkarni",
  "email": "asha@example.com",
  "message": "We would like help redesigning our internal booking tool."
}
```

```json
{
  "ok": false,
  "error": "Could not process your message right now. Please try again later."
}
```

## Environment variables

Copy [`.env.example`](./.env.example) to `.env.local` for local work. Never commit real values, and never prefix a secret with `VITE_` because Vite embeds `VITE_*` variables into the public browser bundle.

| Name | What it is for | Secret? | Where to get it |
| --- | --- | --- | --- |
| `VITE_CONTACT_ENDPOINT` | Endpoint URL baked into the front end at build time. Set to `/api/contact`. | No (public) | Set manually in Vercel project settings and `.env.local` |
| `DATABASE_URL` | Postgres connection string used by `api/contact.ts` to store enquiries and check rate limits. | Yes (secret) | Auto-added by Neon Postgres via Vercel Marketplace |
| `RESEND_API_KEY` | API key used to send enquiry notification emails through Resend. | Yes (secret) | Resend dashboard -> API Keys |
| `CONTACT_TO_EMAIL` | Destination inbox that receives new enquiry notifications. | No (server-only config) | Your team mailbox (set in Vercel project settings) |
| `CONTACT_FROM_EMAIL` | Verified sender address used in the `From` header of notification emails. | No (server-only config) | Resend dashboard -> Domains (after verifying your domain) |
| `IP_HASH_SALT` | Random salt combined with visitor IP before hashing for rate limiting (avoids storing raw IPs). | Yes (secret) | Generate locally (e.g. `openssl rand -hex 32`) |

## How to run it locally

Needs **Node.js 22 or newer**.

### Front end only (available now)

```bash
npm install
npm run dev           # start Vite dev server
npm run build         # type-check (tsc --noEmit) and build to dist/
npm run build:single  # build standalone single HTML file to dist-single/
npm run preview       # preview the production build locally
```

Without `VITE_CONTACT_ENDPOINT` set, the contact form falls back to preparing a `mailto:` email addressed to `site.email` in `src/site.config.ts`.

### With the backend (once Phase 2+ is built)

1. Copy `.env.example` to `.env.local` and fill in your local/dev values.
2. Run the app through the Vercel CLI (`vercel dev`) so `/api/contact` is served alongside the Vite front end.
3. Submit a test message from `#contact` and verify it returns `200 OK`, writes a row to Neon Postgres, and triggers a Resend email.

*(Backend files do not exist yet, so `vercel dev` will only serve the API once `api/contact.ts` is implemented.)*

### Database commands

Both scripts read `DATABASE_URL` from your environment (falling back to `.env.local` if present), print only the database host (never credentials), and ask you to type `yes` interactively before modifying anything:

```bash
npm run db:migrate                   # apply pending SQL files in db/migrations/ once and record them
npm run db:cleanup                   # list enquiries older than 12 months and delete only after confirmation
npm run notify:retry                 # list failed/skipped notifications and resend only after confirmation
npm run smoke -- https://inlay.solutions  # verify /, GET /api/contact (405) & invalid POST (400)
```

## Viewing enquiries in Neon

1. Open the **Neon Console** and select the Inlay project (Singapore `ap-southeast-1`).
2. Open **SQL Editor** (or **Tables → `enquiries`**).
3. Run common read-only queries:

```sql
-- Latest enquiries
SELECT id, created_at, name, email, status, notify_status, environment
FROM enquiries
ORDER BY created_at DESC
LIMIT 25;

-- Enquiries needing follow-up
SELECT id, created_at, name, email, message
FROM enquiries
WHERE status = 'new'
ORDER BY created_at ASC;

-- Enquiries whose email notification failed or was skipped
SELECT id, created_at, notify_status, environment
FROM enquiries
WHERE notify_status IN ('failed', 'skipped')
ORDER BY created_at ASC;
```

To update an enquiry's status (allowed values: `new`, `contacted`, `won`, `lost`, `spam`):

```sql
UPDATE enquiries SET status = 'contacted' WHERE id = '<enquiry-uuid>';
```

## How to change each setting

| Setting | Where to change it | Notes |
| --- | --- | --- |
| Public contact email, city, status line, team bios/photos | `src/site.config.ts` *(locked)* | Confirm before editing `src/` per `AGENTS.md` |
| Recipient inbox for enquiries | Vercel → Settings → Environment Variables (`CONTACT_TO_EMAIL`) | Redeploy to take effect |
| Sender email address (`From`) | Vercel → Settings → Environment Variables (`CONTACT_FROM_EMAIL`) | Must be verified in Resend; redeploy after changing |
| Resend API key | Vercel → Settings → Environment Variables (`RESEND_API_KEY`) | Rotate in Resend Dashboard, update Vercel, redeploy |
| Database connection string | Vercel Neon integration (`DATABASE_URL`) | Re-run `npm run db:migrate` against any new database/branch |
| IP hashing salt | Vercel → Settings → Environment Variables (`IP_HASH_SALT`) | Changing resets the current 1-hour rate-limit grouping |
| Contact form endpoint | Vercel → Settings → Environment Variables (`VITE_CONTACT_ENDPOINT`) | Baked into front end at build time; must rebuild/redeploy |
| Vercel Function region | `vercel.json` (`"regions"`) | Currently `["sin1"]` to match Neon Singapore (`ap-southeast-1`) |
| Security headers & CSP | `vercel.json` (`"headers"`) | Promote `Content-Security-Policy-Report-Only` to `Content-Security-Policy` only after verifying every animation |
| Field limits (`name`, `email`, `message`) & 20 KB body limit | `server/contact-validation.ts` | Update `tests/contact.test.ts` to match |
| Rate limit (5/hr), duplicate window (10 min), daily email cap (80/day), DB timeout (5 s) | `server/enquiries-repo.ts` | Re-run `npm test` after changes |
| Email timeout (8 s), subject format, HTML template | `server/email.ts` (and `scripts/notify-retry.ts`) | Keep escaping all visitor fields in HTML |

## Roadmap

- [x] **Phase 1:** Documentation (`README.md`) and safe environment template (`.env.example`)
- [x] **Phase 2:** `POST /api/contact` Vercel Function (`api/contact.ts`, `server/`), `tsconfig.api.json`, `check:api`, request checks (`405`, `403`, `415`, `413`), Zod validation (`400`), and Vitest tests (`tests/contact.test.ts`)
- [x] **Phase 3:** Neon Postgres migration (`db/migrations/001_enquiries.sql`), `db:migrate` & `db:cleanup` scripts, HMAC-SHA256 IP hashing, atomic rate limiting (`429`), 10-minute duplicate suppression, 5 s DB timeout, `vercel.json` (`sin1`), and fake-DB tests
- [x] **Phase 4:** Resend notification emails (`server/email.ts`), HTML escaping, `Asia/Kolkata` timestamp, `[TEST]` prefix outside production, `Idempotency-Key`, 8 s timeout, 80/day UTC cap, `notify:retry` script, and fake-email tests
- [x] **Phase 5:** Security headers + Report-Only CSP (`vercel.json`), [`docs/launch-checklist.md`](./docs/launch-checklist.md) for `inlay.solutions`, `scripts/smoke-test.ts`, backend security audit & fixes, `npm audit`, and final docs

## Before launch

Follow [`docs/launch-checklist.md`](./docs/launch-checklist.md) for the complete step-by-step release process. Key reminders:

- Replace the contact email in `src/site.config.ts` with one on `inlay.solutions` (note: `src/` is locked, so confirm before editing it)
- Get everyone's OK on their photo, name and role
- Verify `inlay.solutions` in Resend (SPF, DKIM, and starter DMARC)
- Verify zero CSP Report-Only violations across all animations before enforcing `Content-Security-Policy`
- Pages use `#work` style links, so static hosting works without extra routing setup

---

## Admin dashboard

Private internal dashboard for the four Inlay co-founders, served at `/admin` on our existing domain (`inlay.solutions`).
It lives inside this same repository, builds as a second Vite HTML entry (`admin/index.html`), and deploys on the same Vercel project with the same Neon Postgres database.
No new domain, no new repository, and no new Vercel project.

> **Status:** All 9 admin dashboard phases are complete and ready for launch. See [`docs/admin-guide.md`](./docs/admin-guide.md) for operations, exports, backups, and rollbacks.

### Not in version 1

Explicitly out of scope for v1: **chat**, **video calls**, **AI features**, **GST**, and **full accounting**.

### The six screens

When signed out, `/admin` shows a minimal login screen (no public sign-up). Once signed in, co-founders use six screens:

| Screen | Route | Purpose |
| --- | --- | --- |
| **Home** | `/admin` (or `/admin#home`) | At-a-glance snapshot: key numbers, revenue/enquiry overview chart, recent enquiries, upcoming meetings, and open tasks |
| **Clients** | `/admin#clients` | Website enquiries (leads) plus active and past clients, contact details, status triage, and one-click conversion from lead to won client |
| **Projects** | `/admin#projects` | Active and completed client projects linked to a client, owner, stage, deadline, and agreed value |
| **Tasks** | `/admin#tasks` | Team work tracker across `To do`, `Doing`, and `Done`, filterable by project and assignee |
| **Meetings** | `/admin#meetings` | Internal and client calls/meetings with date, time (`Asia/Kolkata`), attendees, agenda notes, and calendar view |
| **Money** | `/admin#money` | Simple payment and invoice tracking (pending, paid, overdue, cancelled) linked to clients/projects — no GST or full accounting |

### Dashboard components to build

All new dashboard components live in `src/admin/components/`.

| Component | Purpose | Used on |
| --- | --- | --- |
| **Dashboard Shell** | Sidebar/mobile navigation, top bar with current co-founder & sign-out button, page header, and auth guard layout | All six signed-in screens (Home, Clients, Projects, Tasks, Meetings, Money) |
| **Stats Cards** | Compact KPI tiles with label, numeric value (`tabular-nums`), and optional comparison note (e.g. open leads, active projects, overdue payments) | Home, Clients, Projects, Money |
| **Data Table** | Reusable sortable/filterable table with empty states, row click handler, and status badges | Clients (enquiries & client list), Projects (list view), Tasks (optional list view) |
| **Orders Table** | Payment/invoice-focused table showing reference, client, project, amount (`₹`), due date, and payment status pill | Money, Home (recent payments summary) |
| **Overview Chart** | Monochrome bar/area chart (black/white/grey tokens matching `src/index.css`) showing monthly enquiries or collected payments | Home, Money |
| **Kanban Board** | Three-column board (`To do`, `Doing`, `Done`) for moving tasks across stages with keyboard-accessible status controls | Tasks, Projects (project-scoped task view) |
| **Calendar** | Month/week grid displaying scheduled meetings and project deadlines in `Asia/Kolkata` | Meetings |
| **Event Card** | Compact card showing meeting title, client/project link, date/time (`IST`), location/link note, and co-founder attendees | Home (upcoming meetings), Meetings (agenda list & selected day panel) |

### Reused website components

Dashboard code may **import** from the public website without editing it. If a component needs slightly different spacing or behaviour, add a thin wrapper under `src/admin/components/`.

| Existing file | Export(s) | Reused where in `/admin` |
| --- | --- | --- |
| `src/components/ui/button.tsx` | `Button` | Login submit, modal/form saves, "Convert to client", "New task", sign-out actions (wrapped for secondary/compact variants if needed) |
| `src/components/ui/card.tsx` | `Card`, `CardContent` | Login box, Stats Cards, Event Card, Kanban task cards, chart container |
| `src/components/ui/field.tsx` | `Field`, `FieldLabel` | Login form, password-change form, client/project/task/meeting/payment forms |
| `src/components/ui/input.tsx` | `Input` | Login, search/filter bars, client/project/task/meeting/payment fields |
| `src/components/ui/textarea.tsx` | `Textarea` | Notes, task descriptions, meeting agendas, enquiry reply notes |
| `src/components/site/mark.tsx` | `Mark`, `Piece` | Sidebar brand mark, login header, loading indicator |
| `src/components/site/heading.tsx` | `Heading` | Optional screen headings where the cut-reveal animation fits |
| `src/lib/utils.ts` | `cn` | Class-name merging across all `src/admin/` components |
| `src/index.css` | Theme tokens, `.on-black`/`.on-white`, `Archivo Variable`, `.btn`, `.field`, `.chip`, `.cut` | Shared monochrome design system, typography, focus rings, and reduced-motion rules |
| `src/assets/` | `aditya.jpg`, `shravan.jpg`, `amey.jpg`, `aarav.jpg`, `mark-black.svg` | Co-founder avatars on tasks, meetings, and top bar; brand mark on login |

*(Marketing-only components — `aperture-scroll-hero`, `fancy-fluid-cursor`, `immersive-full-screen-nav`, `wordmark-reveal-footer`, `stacking-cards`, `motion-scroll-horizontal`, `scroll-velocity-text`, `hover-image-reveal`, `reading-text-reveal`, `contact-form`, `demos`, and `art` — are not imported into `/admin`.)*

### Admin architecture diagrams

#### a. How `/admin`, the public site, the APIs and Neon fit together

```mermaid
flowchart LR
    VIS["Public visitor"]
    TEAM["4 co-founders"]
    PUB["Public site (index.html at /)"]
    ADM["Admin SPA (admin/index.html at /admin)"]
    PUBAPI["Public API (/api/contact)"]
    ADMAPI["Admin API (/api/admin/*)"]
    DB["Neon Postgres (shared DB)"]
    MAIL["Resend (enquiry alerts)"]

    VIS -->|"Browse & enquire"| PUB
    PUB -->|"POST JSON"| PUBAPI
    PUBAPI -->|"Save enquiry"| DB
    PUBAPI -->|"Notify team"| MAIL
    MAIL -->|"Email alert"| TEAM

    TEAM -->|"Sign in at /admin"| ADM
    ADM -->|"Cookie-authenticated requests"| ADMAPI
    ADMAPI -->|"Read/write all tables"| DB

    classDef visitor fill:#dbeafe,stroke:#1d4ed8,color:#1e3a8a,stroke-width:2px
    classDef team fill:#dcfce7,stroke:#15803d,color:#14532d,stroke-width:2px
    classDef pub fill:#ede9fe,stroke:#6d28d9,color:#2e1065,stroke-width:2px
    classDef adm fill:#e0f2fe,stroke:#0369a1,color:#0c4a6e,stroke-width:2px
    classDef api fill:#ccfbf1,stroke:#0f766e,color:#134e4a,stroke-width:2px
    classDef db fill:#fef3c7,stroke:#b45309,color:#78350f,stroke-width:2px
    classDef mail fill:#ffe4e6,stroke:#be123c,color:#881337,stroke-width:2px

    class VIS visitor
    class TEAM team
    class PUB pub
    class ADM adm
    class PUBAPI,ADMAPI api
    class DB db
    class MAIL mail
```

**Legend:**
- **Blue:** Public website visitors
- **Green:** The 4 Inlay co-founders
- **Purple:** Existing locked public site (`/`)
- **Sky blue:** New admin dashboard entry (`/admin`)
- **Teal:** Vercel Functions (`/api/contact` public, `/api/admin/*` protected)
- **Amber:** Shared Neon Postgres database (`sin1` / `ap-southeast-1`)
- **Rose:** Resend email notifications for incoming enquiries

#### b. Login flow

```mermaid
flowchart TD
    OPEN["Co-founder opens /admin"] --> SESS{"Valid session cookie?"}
    SESS -->|"Expired or missing"| FORM["Show login form (email + password)"]
    SESS -->|"Valid & active"| CHECKPW{"Must change password?"}

    FORM --> SUBMIT["POST /api/admin/login"]
    SUBMIT --> LIMIT{"Too many failed attempts?"}
    LIMIT -->|"Yes"| R429["429 Locked temporarily (Retry-After)"]
    LIMIT -->|"No"| VERIFY["Verify scrypt hash (timingSafeEqual)"]
    VERIFY -->|"Wrong password"| FAIL["Record failure, reply 401"]
    FAIL --> FORM
    VERIFY -->|"Correct password"| CREATE["Create hashed session (HttpOnly cookie)"]
    CREATE --> CHECKPW

    CHECKPW -->|"Yes (first login)"| CHANGE["Force password change (/api/admin/password)"]
    CHANGE -->|"Saved"| DASH["Open /admin dashboard"]
    CHECKPW -->|"No"| DASH

    classDef entry fill:#dbeafe,stroke:#1d4ed8,color:#1e3a8a,stroke-width:2px
    classDef check fill:#ccfbf1,stroke:#0f766e,color:#134e4a,stroke-width:2px
    classDef form fill:#ede9fe,stroke:#6d28d9,color:#2e1065,stroke-width:2px
    classDef warn fill:#ffedd5,stroke:#c2410c,color:#7c2d12,stroke-width:2px
    classDef fail fill:#fee2e2,stroke:#b91c1c,color:#7f1d1d,stroke-width:2px
    classDef ok fill:#dcfce7,stroke:#15803d,color:#14532d,stroke-width:2px
    classDef first fill:#fef3c7,stroke:#b45309,color:#78350f,stroke-width:2px

    class OPEN,SUBMIT entry
    class SESS,LIMIT,VERIFY,CHECKPW check
    class FORM form
    class R429 warn
    class FAIL fail
    class CREATE,DASH ok
    class CHANGE first
```

**Legend:**
- **Blue:** Entry and login submission
- **Teal:** Server-side checks (session, rate limit, `scrypt` verification, first-login flag)
- **Purple:** Login form UI (no public sign-up link)
- **Orange:** Brute-force protection (`429` with `Retry-After`)
- **Red:** Wrong password (`401`, generic message — never reveals whether the email exists)
- **Amber:** First-login mandatory password change before dashboard access
- **Green:** Active authenticated session and dashboard access

#### c. Enquiry to payment lifecycle

```mermaid
flowchart LR
    ENQ["Website enquiry (enquiries: status=new)"]
    LEAD["Lead triage (status=contacted)"]
    LOST["Closed / Spam (status=lost or spam)"]
    WON["Won client (clients row + status=won)"]
    PROJ["Project (projects row linked to client)"]
    PAY["Payment / Invoice (payments: pending -> paid)"]

    ENQ -->|"Co-founder reviews & replies"| LEAD
    LEAD -->|"Not a fit / spam"| LOST
    LEAD -->|"Deal signed (convert action)"| WON
    WON -->|"Scope & deadline set"| PROJ
    PROJ -->|"Milestone billed & received"| PAY

    classDef enquiry fill:#dbeafe,stroke:#1d4ed8,color:#1e3a8a,stroke-width:2px
    classDef lead fill:#e0f2fe,stroke:#0369a1,color:#0c4a6e,stroke-width:2px
    classDef lost fill:#fee2e2,stroke:#b91c1c,color:#7f1d1d,stroke-width:2px
    classDef client fill:#dcfce7,stroke:#15803d,color:#14532d,stroke-width:2px
    classDef project fill:#ede9fe,stroke:#6d28d9,color:#2e1065,stroke-width:2px
    classDef money fill:#fef3c7,stroke:#b45309,color:#78350f,stroke-width:2px

    class ENQ enquiry
    class LEAD lead
    class LOST lost
    class WON client
    class PROJ project
    class PAY money
```

**Legend:**
- **Blue:** Incoming public enquiry saved by `POST /api/contact`
- **Sky blue:** Active lead under follow-up in `/admin#clients`
- **Red:** Enquiry closed as `lost` or `spam`
- **Green:** Converted client record linked back to the original enquiry
- **Purple:** Client project created in `/admin#projects`
- **Amber:** Payment tracked in `/admin#money` from `pending` to `paid` (or `overdue` / `cancelled`)

#### d. Task lifecycle (Kanban Board)

```mermaid
flowchart LR
    TODO["To do (status=todo)"]
    DOING["Doing (status=doing)"]
    DONE["Done (status=done)"]

    TODO -->|"Start work (PATCH /api/admin/tasks/:id)"| DOING
    DOING -->|"Mark complete"| DONE
    DOING -->|"Blocked / paused"| TODO
    DONE -->|"Reopen if needed"| DOING

    classDef todo fill:#f1f5f9,stroke:#475569,color:#0f172a,stroke-width:2px
    classDef doing fill:#fef3c7,stroke:#b45309,color:#78350f,stroke-width:2px
    classDef done fill:#dcfce7,stroke:#15803d,color:#14532d,stroke-width:2px

    class TODO todo
    class DOING doing
    class DONE done
```

**Legend:**
- **Slate:** Queued work in **To do**
- **Amber:** In-progress work in **Doing**
- **Green:** Completed work in **Done**

### Database schema (ER diagram)

The existing `enquiries` table stays compatible with `POST /api/contact`; all other tables below are new for `/admin`.

```mermaid
erDiagram
    admin_users ||--o{ admin_sessions : "has"
    admin_users ||--o{ audit_log : "records"
    admin_users ||--o{ clients : "owns"
    admin_users ||--o{ projects : "leads"
    admin_users ||--o{ tasks : "assigned_to"
    enquiries ||--o| clients : "converts_to"
    clients ||--o{ projects : "has"
    clients ||--o{ meetings : "schedules"
    clients ||--o{ payments : "billed"
    projects ||--o{ tasks : "contains"
    projects ||--o{ meetings : "reviews"
    projects ||--o{ payments : "tracks"

    admin_users {
        uuid id PK
        text email UK
        text name
        text role
        text password_hash
        boolean must_change_password
        boolean is_active
        timestamptz created_at
    }

    admin_sessions {
        uuid id PK
        uuid user_id FK
        text token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
        timestamptz created_at
    }

    login_attempts {
        uuid id PK
        text email_hash
        text ip_hash
        boolean succeeded
        timestamptz created_at
    }

    enquiries {
        uuid id PK
        timestamptz created_at
        text name
        text email
        text message
        text status
        text notify_status
        text environment
        text ip_hash
    }

    clients {
        uuid id PK
        uuid enquiry_id FK
        uuid owner_id FK
        text name
        text company
        text email
        text phone
        text status
        text notes
        timestamptz created_at
    }

    projects {
        uuid id PK
        uuid client_id FK
        uuid owner_id FK
        text title
        text status
        numeric value_inr
        date start_date
        date due_date
        text notes
        timestamptz created_at
    }

    tasks {
        uuid id PK
        uuid project_id FK
        uuid assignee_id FK
        text title
        text description
        text status
        text priority
        int position
        date due_date
        timestamptz created_at
    }

    meetings {
        uuid id PK
        uuid client_id FK
        uuid project_id FK
        text title
        timestamptz starts_at
        timestamptz ends_at
        text location_or_link
        text attendees
        text notes
        timestamptz created_at
    }

    payments {
        uuid id PK
        uuid client_id FK
        uuid project_id FK
        text reference UK
        text label
        numeric amount_inr
        text status
        date due_date
        date paid_at
        timestamptz created_at
    }

    audit_log {
        uuid id PK
        uuid actor_id FK
        text action
        text entity_type
        uuid entity_id
        jsonb metadata
        timestamptz created_at
    }
```

### Updated folder structure (locked vs new)

```text
inlay/
├── index.html                    # 🔒 Locked public site HTML entry
├── reference/                    # 🔒 Locked public site references
├── public/                       # 🔒 Existing public favicons & touch icon
├── vite.config.ts                # ⚙️  Edit ONLY to add admin/index.html build entry
│
├── src/
│   ├── App.tsx, main.tsx, ...    # 🔒 Locked public site (never edit)
│   ├── components/               # 🔒 Locked shared UI — dashboard may import only
│   ├── lib/                      # 🔒 Locked helpers — dashboard may import only
│   ├── assets/                   # 🔒 Locked photos/logo — dashboard may import only
│   ├── index.css                 # 🔒 Locked design tokens — dashboard may import only
│   └── admin/                    # ✨ New (planned) — all admin dashboard front-end code
│       ├── main.tsx              # Admin React entry point
│       ├── AdminApp.tsx          # Auth gate + hash routing for the 6 screens
│       ├── components/           # Dashboard Shell, Stats Cards, Data Table, Orders Table,
│       │                         # Overview Chart, Kanban Board, Calendar, Event Card, wrappers
│       ├── screens/              # Login, Home, Clients, Projects, Tasks, Meetings, Money
│       └── lib/                  # Typed API client for /api/admin/*
│
├── admin/                        # ✨ New (planned)
│   └── index.html                # Second Vite HTML entry served at /admin
│
├── api/
│   ├── contact.ts                # Existing public POST /api/contact
│   └── admin.ts                  # ✨ New — single Vercel Function routing all /api/admin/*
├── server/
│   ├── contact-*.ts, email.ts,   # Existing public enquiry backend
│   │   enquiries-repo.ts
│   └── admin/                    # ✨ New — scrypt passwords, sessions, repo & router
├── db/migrations/
│   ├── 001_enquiries.sql         # Existing public enquiries table
│   └── 002_dashboard.sql         # ✨ New — dashboard schema (10 tables, docs/database.md)
├── scripts/
│   ├── ...                       # Existing DB, retry, and smoke-test scripts
│   └── admin-user.ts             # ✨ New — CLI: npm run admin:user -- <add|reset|disable|list>
└── tests/
    ├── contact.test.ts           # Existing contact form tests
    └── admin/                    # ✨ New (planned) — auth, session, and admin API tests
```

### API routes under `/api/admin` (planned)

Every route below returns JSON with `Cache-Control: no-store`, sets no CORS headers, validates request bodies with Zod, and enforces `Origin` host matching on mutations (`POST`, `PATCH`, `DELETE`). Except for `POST /api/admin/login`, **every route checks the session on the server** and returns `401` if unauthenticated.

| Method | Route | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/admin/login` | Public (rate-limited) | Verify email + `scrypt` password hash, issue `HttpOnly` session cookie |
| `POST` | `/api/admin/logout` | Session | Revoke current session row in DB and clear cookie |
| `GET` | `/api/admin/me` | Session | Return signed-in co-founder profile and `must_change_password` flag |
| `POST` | `/api/admin/password` | Session | Change password (required on first login); revokes other sessions |
| `GET` | `/api/admin/overview` | Session | Aggregated stats, chart series, recent enquiries, upcoming meetings, open tasks |
| `GET` | `/api/admin/enquiries` | Session | List/filter website enquiries from `enquiries` |
| `PATCH` | `/api/admin/enquiries/[id]` | Session | Update enquiry `status` (`new`, `contacted`, `won`, `lost`, `spam`) |
| `POST` | `/api/admin/enquiries/[id]/convert` | Session | Create a `clients` row from an enquiry and mark it `won` in one transaction |
| `GET` / `POST` | `/api/admin/clients` | Session | List clients or add a new client |
| `GET` / `PATCH` / `DELETE` | `/api/admin/clients/[id]` | Session | View, edit, or archive/delete a client |
| `GET` / `POST` | `/api/admin/projects` | Session | List projects or create a project for a client |
| `GET` / `PATCH` / `DELETE` | `/api/admin/projects/[id]` | Session | View, update, or remove a project |
| `GET` / `POST` | `/api/admin/tasks` | Session | List tasks (for Kanban/list) or create a task |
| `PATCH` / `DELETE` | `/api/admin/tasks/[id]` | Session | Move task (`todo`/`doing`/`done`), reorder, reassign, edit, or delete |
| `GET` / `POST` | `/api/admin/meetings` | Session | List meetings (range filter for Calendar) or create a meeting |
| `PATCH` / `DELETE` | `/api/admin/meetings/[id]` | Session | Edit or cancel a meeting |
| `GET` / `POST` | `/api/admin/payments` | Session | List payments (`Orders Table`) or record a new invoice/payment |
| `PATCH` / `DELETE` | `/api/admin/payments/[id]` | Session | Update payment status (`pending`, `paid`, `overdue`, `cancelled`) or delete |

### Security rules

- **Server-side session check on every request:** Every `/api/admin/*` route (except `/api/admin/login`) verifies the session cookie against `admin_sessions` in Postgres before reading or changing any data. Client-side UI guards are for convenience only.
- **`scrypt` password hashes only:** Passwords are never stored or logged in plain text. Hash with Node's built-in `crypto.scrypt` using a unique random per-user salt, and verify with `crypto.timingSafeEqual`.
- **No public sign-up:** Only the 4 co-founders have accounts, created through a local interactive CLI script (`scripts/admin-seed.ts`). Temporary passwords force a change on first login (`must_change_password = true`).
- **Session cookies:** Opaque random token (32 bytes); only its SHA-256 hash is stored in `admin_sessions`. Cookie flags: `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/api/admin`, server-side expiry and revocation.
- **Brute-force protection:** Failed logins are tracked in `login_attempts` (with hashed email and hashed IP — no raw IPs). Repeated failures return `429` with `Retry-After`. Wrong email and wrong password both return the same generic `401` message.
- **No indexing & no caching:** Serve `/admin` and `/api/admin/*` with `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store`.
- **Injection & privacy hygiene:** Parameterised SQL only (`@neondatabase/serverless`), Zod validation on all inputs, `Origin` host check on state-changing requests, no CORS headers, `audit_log` for sensitive actions (login, password change, convert, delete), and never log passwords, tokens, or visitor PII.

### Admin dashboard roadmap

- [x] **Phase 1:** README — architecture, diagrams, schema, routes, security rules, and updated `AGENTS.md`
- [x] **Phase 2:** Admin page and layout — `admin/index.html`, `vite.config.ts` multi-entry, `vercel.json` `/admin` route, and `Dashboard Shell`
- [x] **Phase 3:** Dashboard components — `Stats Cards`, `Data Table`, `Orders Table`, `Overview Chart`, `Kanban Board`, `Calendar`, and `Event Card`
- [x] **Phase 4:** Database — `db/migrations/002_dashboard.sql` (`dashboard` schema with users, sessions, login_attempts, clients, projects, tasks, meetings, meeting_people, payments, activity) and `docs/database.md`
- [x] **Phase 5:** Login — `scrypt` (`N=32768, r=8, p=3`), hashed session cookies (`__Host-`, `HttpOnly`, `Secure`, `SameSite=Strict`, 7d idle / 30d max), single `api/admin.ts` router, `npm run admin:user` CLI (max 4 active), login rate limit, forced first-login password change, wired UI, and fake-DB tests
- [x] **Phase 6:** API — dashboard routes (`users`, `home`, `money/summary`, `search`, `clients`, `projects`, `tasks`, `meetings`, `payments`) inside `api/admin.ts` with `.strict()` Zod checks, `409` optimistic locking, archive/restore, IST date rules, `src/admin/api.ts`, and fake-DB tests
- [x] **Phase 7:** Screens — wired Home, Clients, Projects, Tasks, Meetings, and Money to `/api/admin/*` with lazy screen chunks, side-panel forms, `409` conflict comparison, 8 s archive Undo, `/` global search, tab-return refresh, and no sample data in production builds
- [x] **Phase 8:** Website enquiries — read production `enquiries` via protected `/api/admin/enquiries*` routes, Home inbox box, Clients count badge, atomic convert-to-client (`enquiry_id`), duplicate-email append, spam/handled actions, plain-text-only rendering, and fake-DB tests (`api/contact.ts` untouched)
- [x] **Phase 9:** Security and launch — full security review + fixes, automatic 401 route-manifest test, `dist/` secret/email scan, enforced `/admin` CSP + `noindex`, `Inlay Team` web manifest, extended smoke test, `npm run admin:export` (CSV formula-safe), [`docs/admin-guide.md`](./docs/admin-guide.md), and `npm audit`
