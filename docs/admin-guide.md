# Inlay Admin Dashboard Guide

A plain-language guide for the four co-founders running `/admin` on `inlay.solutions`.

## Logging in

1. Open `https://www.inlay.solutions/admin`.
2. Enter your Inlay email and password.
3. On your very first login (or right after a password reset), you will see **Choose your password**. Pick a new password that is at least 12 characters long and does not contain your name, email, or the word `inlay`. Spaces and pasted passphrases work great.
4. You stay signed in for up to 7 days of inactivity (30 days maximum). Always log out if you use a shared computer.

> **Tip (phone home screen):** Open `/admin` in Safari or Chrome on your phone and choose **Add to Home Screen**. It installs as **Inlay Team** with the Inlay icon. No dashboard data is stored offline on the phone.

## Resetting a password

- **If you remember your password:** Click **Change password** in the left menu (or the mobile menu). Changing it automatically signs out all your other devices.
- **If you forgot your password:** There is no automatic reset email (to prevent account hijacking). Another co-founder with access to the repo and `.env.local` runs:

```bash
npm run admin:user -- reset
```

They confirm the database host, pick your account, and send you the temporary password **once** over a private channel. Your old sessions are ended immediately, and you will be forced to pick a new password on login.

## Removing a co-founder's access

Run:

```bash
npm run admin:user -- disable
```

Confirm the database host and select the account. Their login is turned off **immediately**, and every active session on every device ends at once. None of their past clients, tasks, meetings, or notes are deleted.

To check which accounts exist and are active (never prints password hashes):

```bash
npm run admin:user -- list
```

## Exporting your data

Save a complete backup of `clients`, `projects`, `tasks`, `meetings`, and `payments` as CSV files:

```bash
npm run admin:export
```

Files are written to `exports/<timestamp>/`, which is ignored by git so private client data can never be accidentally committed. Every cell is protected against spreadsheet formula injection before opening in Excel, Google Sheets, or Numbers.

Delete old local export folders from your computer when you no longer need them.

## Restoring from a Neon backup

1. Open the **Neon Console** and select the Inlay project (Singapore `ap-southeast-1`).
2. Go to **Branches** → **Restore** (or create a branch from a past point in time).
3. Inspect the restored branch first to confirm the `dashboard` and `public.enquiries` tables look right.
4. Only swap/restore the production branch once verified — then test `/admin` and run the smoke test:

```bash
npm run smoke -- https://www.inlay.solutions
```

## Rolling back in Vercel

If a new deployment breaks `/admin` or the public site:

1. Open the **Vercel Dashboard** → the Inlay project → **Deployments**.
2. Find the last working production deployment.
3. Open its `…` menu and click **Instant Rollback** (or **Promote to Production**).
4. Traffic switches back within seconds. Check both `/` and `/admin`, then run:

```bash
npm run smoke -- https://www.inlay.solutions
```

> **Important:** The public contact form (`POST /api/contact`) runs independently of `/admin`. Even if the dashboard has a bug, visitors can still send enquiries and they are saved to Neon and emailed as usual.
