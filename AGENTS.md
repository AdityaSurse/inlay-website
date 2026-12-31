# Rules for every AI agent working in this repository

The public website is finished and approved. The only jobs here are the backend and the private co-founder admin dashboard at `/admin`.

## Never change
- Anything in `src/` (except `src/admin/`), `reference/` or `index.html`
- Any public website design, animations, layout, colours, fonts, wording, photos or page behaviour
- The versions of existing dependencies

If a task seems to need a public website change, stop and ask. Do not make it.

## You may add or change
- `admin/index.html` — the second HTML entry for `/admin`
- `src/admin/` — all admin dashboard front-end code (including wrappers in `src/admin/components/`)
- `vite.config.ts` — **only** to add the `admin` entry to the build (do not change `base`, plugins or aliases)
- `api/`, `server/`, `db/`, `tests/`, `docs/`, `scripts/`
- `vercel.json`, `tsconfig.json` / `tsconfig.api.json` (and any new tsconfig files), `.env.example`, `.gitignore`, `README.md`
- `package.json`: only new dependencies and scripts needed for the backend or admin dashboard. Keep `dev`, `build`, `build:single` and `preview` as they are.

## Reusing shared code in the dashboard
- Code in `src/admin/` may **import** from `src/components/`, `src/lib/`, `src/assets/` and `src/index.css`.
- Code in `src/admin/` must **never edit** any of those files.
- If a shared component does not fit the dashboard, create a small wrapper inside `src/admin/components/`.

## The contract the public front end already follows (src/lib/contact.ts)
- It reads `VITE_CONTACT_ENDPOINT` when the site is built. We set it to `/api/contact`.
- It sends `POST` with JSON `{ "name": string, "email": string, "message": string }`.
- Any 2xx answer shows the success message. Anything else shows the error message and keeps what the visitor typed.

## Check before finishing any task
    git diff --stat before-admin -- src reference index.html ':(exclude)src/admin'
This must print nothing. If it prints anything, undo those changes.

## Secrets
Never put a real key, password or database address in code, logs, tests or a commit. Never give a secret a name starting with `VITE_`, because those are visible to every visitor.
