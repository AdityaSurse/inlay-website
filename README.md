# Inlay website

Marketing and enquiry website for Inlay, a small studio based in Pune.
The front end is finished and approved; this repository is now adding a minimal serverless backend for the contact form.
Enquiries are validated, saved to Neon Postgres, and emailed to the team via Resend through a single Vercel Function.

> **Status:** Phase 4 complete — `POST /api/contact` validates, hashes IPs, enforces rate limits/duplicates, saves enquiries to Neon Postgres, and sends awaited Resend notifications with an 80/day cap. Follow [`AGENTS.md`](./AGENTS.md) before making any changes.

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
├── docs/                     # Backend (planned) — extra operational/architecture notes
├── scripts/                  # Backend — database and notification scripts
│   ├── db-migrate.ts         # Interactive migration runner (npm run db:migrate)
│   ├── db-cleanup.ts         # Interactive 12-month retention cleanup (npm run db:cleanup)
│   └── notify-retry.ts       # Interactive retry for failed/skipped emails (npm run notify:retry)
├── tsconfig.api.json         # Backend — TypeScript config for api/, server/, tests/, scripts/
└── vercel.json               # Backend — pins Vercel Functions to sin1 (Singapore)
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
npm run db:migrate     # apply pending SQL files in db/migrations/ once and record them
npm run db:cleanup     # list enquiries older than 12 months and delete only after confirmation
npm run notify:retry   # list failed/skipped notifications and resend only after confirmation
```

## Roadmap

- [x] **Phase 1:** Documentation (`README.md`) and safe environment template (`.env.example`)
- [x] **Phase 2:** `POST /api/contact` Vercel Function (`api/contact.ts`, `server/`), `tsconfig.api.json`, `check:api`, request checks (`405`, `403`, `415`, `413`), Zod validation (`400`), and Vitest tests (`tests/contact.test.ts`)
- [x] **Phase 3:** Neon Postgres migration (`db/migrations/001_enquiries.sql`), `db:migrate` & `db:cleanup` scripts, HMAC-SHA256 IP hashing, atomic rate limiting (`429`), 10-minute duplicate suppression, 5 s DB timeout, `vercel.json` (`sin1`), and fake-DB tests
- [x] **Phase 4:** Resend notification emails (`server/email.ts`), HTML escaping, `Asia/Kolkata` timestamp, `[TEST]` prefix outside production, `Idempotency-Key`, 8 s timeout, 80/day UTC cap, `notify:retry` script, and fake-email tests
- [ ] **Phase 5:** Vercel deployment, Neon & Resend integration, custom domain setup, and pre-launch checks

## Before launch

- Replace the contact email in `src/site.config.ts` with one on your own domain (note: `src/` is locked, so confirm before editing it)
- Get everyone's OK on their photo, name and role
- Verify your sending domain in Resend so `CONTACT_FROM_EMAIL` passes SPF/DKIM
- Pages use `#work` style links, so static hosting works without extra routing setup
