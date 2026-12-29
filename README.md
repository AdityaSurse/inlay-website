# Inlay website

Building the backend? Start with `BACKEND_PROMPTS.md`.

React, TypeScript, Vite and Tailwind 4. Needs Node 22 or newer.

    npm install
    npm run dev       # work on it locally
    npm run build     # type-check and build to dist/

## Where things are

- `src/site.config.ts`: email, city, status line, page links, team names, roles and photos
- `src/pages/`: Home, Work, About, Contact
- `src/components/ui/`: the 12 components from 21st.dev, adapted for Inlay
- `src/components/site/`: logo, intro, page transition, demos, service drawings
- `src/index.css`: colours, type and the logo-shaped cut

## Connecting the backend

Create a `.env` file with `VITE_CONTACT_ENDPOINT=https://your-api/contact`. The contact form then sends
`POST { name, email, message }` as JSON and shows a success or error message. Without it, the form
prepares an email for the visitor to send. The code is in `src/lib/contact.ts`.

## Before launch

- Replace the contact email with one on your own domain
- Get everyone's OK on their photo, name and role
- Pages use `#work` style links, so any static host works without extra setup

## Reference files

`reference/` holds the finished site as one HTML file, the logo and the team photos.
