# Rules for every AI agent working in this repository

The front end is finished and approved. The only job here is the backend.

## Never change
- Anything in `src/`, `reference/`, `index.html` or `vite.config.ts`
- Design, animations, layout, colours, fonts, wording, photos or page behaviour
- The versions of existing dependencies

If a task seems to need a front-end change, stop and ask. Do not make it.

## You may add or change
- `api/`, `server/`, `db/`, `tests/`, `docs/`, `scripts/`
- `vercel.json`, `tsconfig.api.json`, `.env.example`, `.gitignore`, `README.md`
- `package.json`: only new backend dependencies and new scripts. Keep `dev`, `build`, `build:single` and `preview` as they are.

## The contract the front end already follows (src/lib/contact.ts)
- It reads `VITE_CONTACT_ENDPOINT` when the site is built. We set it to `/api/contact`.
- It sends `POST` with JSON `{ "name": string, "email": string, "message": string }`.
- Any 2xx answer shows the success message. Anything else shows the error message and keeps what the visitor typed.

## Check before finishing any task
    git diff --stat frontend-v1 -- src reference index.html vite.config.ts
This must print nothing. If it prints anything, undo those changes.

## Secrets
Never put a real key, password or database address in code, logs, tests or a commit. Never give a secret a name starting with `VITE_`, because those are visible to every visitor.
