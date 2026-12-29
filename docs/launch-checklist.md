# Launch checklist — `inlay.solutions`

Follow this checklist in order when taking the Inlay website live. Do not skip the report-only CSP check or the phone test.

## 1. Domain & DNS (`inlay.solutions`)

- [ ] Add `inlay.solutions` and `www.inlay.solutions` under **Vercel Project → Settings → Domains**.
- [ ] In your DNS registrar, add the exact DNS records Vercel displays:
  - Apex (`@`) `A` record pointing to the IP address shown by Vercel.
  - Subdomain (`www`) `CNAME` record pointing to the hostname shown by Vercel.
- [ ] Wait until Vercel shows **Valid Configuration** for both domains (propagation usually takes a few minutes to an hour).
- [ ] Do not leave stale `A`, `AAAA`, or `CNAME` records from an older host.

## 2. `www` redirect

- [ ] In **Vercel → Settings → Domains**, set `inlay.solutions` as the primary domain.
- [ ] Configure `www.inlay.solutions` to **308 Redirect** to `https://inlay.solutions`.
- [ ] Verify in a browser or with `curl -I https://www.inlay.solutions` that it returns a redirect to `https://inlay.solutions/`.

## 3. HTTPS & security headers

- [ ] Confirm Vercel has issued a valid TLS certificate for both `inlay.solutions` and `www.inlay.solutions`.
- [ ] Confirm `http://inlay.solutions` redirects to `https://inlay.solutions`.
- [ ] Check response headers on `https://inlay.solutions`:
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `X-Frame-Options: DENY`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
  - `Content-Security-Policy-Report-Only: ...`
- [ ] Click through every page (`#home`, `#work`, `#about`, `#contact`), demos, nav overlay, WebGL/WebGPU cursor, and form while watching DevTools Console.
- [ ] Only **after** confirming zero CSP report-only violations and every animation works, change `Content-Security-Policy-Report-Only` to `Content-Security-Policy` in `vercel.json` in a follow-up deploy.

## 4. Email DNS: SPF, DKIM, and DMARC (Resend)

- [ ] Add `inlay.solutions` in **Resend Dashboard → Domains** (choose Singapore/closest region if offered).
- [ ] Add every **DKIM** (`TXT` or `CNAME`) and **SPF** (`MX` / `TXT` on Resend's return-path subdomain, e.g. `send.inlay.solutions`) record shown by Resend to your DNS registrar.
- [ ] Wait until Resend shows **Verified**.
- [ ] Add a starter **DMARC** record on `_dmarc.inlay.solutions`:
  - Type: `TXT`
  - Host: `_dmarc`
  - Value: `v=DMARC1; p=none; rua=mailto:dmarc@inlay.solutions`
  - *(After a few weeks of clean reports, tighten `p=none` to `p=quarantine` or `p=reject`.)*
- [ ] Confirm `CONTACT_FROM_EMAIL` uses your verified domain (e.g. `Inlay Website <hello@inlay.solutions>`).

## 5. Vercel environment variables

Set these in **Vercel Project → Settings → Environment Variables**. Never prefix a secret with `VITE_`.

| Variable | Environments | Notes |
| --- | --- | --- |
| `VITE_CONTACT_ENDPOINT` | Production, Preview | Set to `/api/contact` (baked in at build time — redeploy after changing). |
| `DATABASE_URL` | Production, Preview | Added automatically by the Neon Marketplace integration. Use a separate branch/DB for Preview if desired. |
| `RESEND_API_KEY` | Production, Preview | From Resend Dashboard → API Keys (sending-only permission for `inlay.solutions`). |
| `CONTACT_TO_EMAIL` | Production, Preview | Team inbox that receives enquiries. |
| `CONTACT_FROM_EMAIL` | Production, Preview | Verified sender on `inlay.solutions`, e.g. `Inlay Website <hello@inlay.solutions>`. |
| `IP_HASH_SALT` | Production, Preview | Long random string (`openssl rand -hex 32`). Keep stable so hourly rate limits stay consistent. |

- [ ] Confirm `001_enquiries.sql` has already been applied to the **production** Neon database (`npm run db:migrate`).
- [ ] Confirm Vercel Functions run in `sin1` (configured in `vercel.json`).
- [ ] Trigger a fresh **Production** deploy so `VITE_CONTACT_ENDPOINT` is baked into the bundle.

## 6. Automated smoke test (no enquiry created)

Run after the production deploy is live:

```bash
npm run smoke -- https://inlay.solutions
```

- [ ] Home page returns `200` and HTML.
- [ ] `GET /api/contact` returns `405` with `Allow: POST` and `Cache-Control: no-store`.
- [ ] Invalid `POST /api/contact` (`{}`) returns `400` (`validation_error`) and `Cache-Control: no-store`.
- [ ] All security headers reported present.

## 7. One real test enquiry

- [ ] Open `https://inlay.solutions/#contact` on desktop.
- [ ] Submit one real test enquiry with a real email address you can check.
- [ ] Confirm the success message appears and the form resets.
- [ ] In **Neon Console → SQL Editor**, confirm the new row exists:
  ```sql
  SELECT id, created_at, status, notify_status, environment
  FROM enquiries
  ORDER BY created_at DESC
  LIMIT 5;
  ```
  - `environment` should be `production`.
  - `notify_status` should be `sent`.
  - Confirm `ip_hash` is a 64-character hex string (not your raw IP).
- [ ] Confirm the notification email arrived at `CONTACT_TO_EMAIL`:
  - Subject is `New enquiry from <name>` (no `[TEST]` prefix).
  - Time is in `Asia/Kolkata` (`IST`).
  - Enquiry ID matches the Neon row.
  - Clicking **Reply** addresses the visitor's email.
- [ ] Confirm no automatic reply was sent to the visitor email.
- [ ] Confirm **Vercel → Logs** contains only `{ requestId, status, durationMs }` — no name, email, message, or IP.
- [ ] Delete or mark the test row (`UPDATE enquiries SET status = 'spam' WHERE id = '...';` or delete that specific test row).

## 8. Phone test

Test on at least one real iPhone (Safari) and one real Android phone (Chrome):

- [ ] Load `https://inlay.solutions` over mobile data (not just Wi-Fi).
- [ ] Check hero scroll opening, stacking service cards, horizontal scroll section, and all three demos.
- [ ] Check the full-screen navigation overlay opens, links work (`#home`, `#work`, `#about`, `#contact`), and closes cleanly.
- [ ] Check bundled fonts (`Archivo`) load properly and layout has no horizontal overflow.
- [ ] Tap into the contact form fields — confirm no awkward zoom/clipping and the submit button is easy to tap.
- [ ] Confirm `inlay.solutions` displays the padlock (valid HTTPS) with no mixed-content warnings.

## 9. How to roll back in Vercel

If anything breaks after a release:

1. Go to **Vercel Dashboard → Project → Deployments**.
2. Find the last known-good **Production** deployment.
3. Click **`…` → Promote to Production** (or **Instant Rollback**). Traffic switches back within seconds — no rebuild needed.
4. **If an environment variable caused the issue:** restore the previous value in **Settings → Environment Variables**, then redeploy the working deployment (env var changes are not applied until a deploy).
5. **If a database migration was involved:** do **not** drop tables blindly. Check whether the previous code is compatible with the additive migration; if needed, write a forward-fix SQL migration or restore from a Neon Point-in-Time Restore branch in the Neon Console.
