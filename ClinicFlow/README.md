# ClinicFlow

ClinicFlow is a clinic operations application built with React, TypeScript, Vite, Tailwind CSS, Express, Prisma, and SQLite. The local database stores currency as integer cents to avoid floating-point billing errors.

## Requirements

- Node.js LTS (Node 20 or newer)
- npm

## First-time setup (PowerShell)

Run these commands from the project directory:

```powershell
cd C:\Users\HP\Desktop\clinic\code\ClinicFlow
npm install
npm run db:generate
npm run db:migrate
npm run build
```

`db:migrate` creates the local SQLite database and applies the versioned schema. It does not insert example patients or financial records. Keep the database file and `.env` private; both are excluded from Git.

### Create the first administrator

There are no default accounts or passwords. Open `apps\api\.env` in a local editor and add:

```dotenv
BOOTSTRAP_ADMIN_NAME="Your name"
BOOTSTRAP_ADMIN_EMAIL="your-email@example.com"
BOOTSTRAP_ADMIN_PASSWORD="a-long-unique-password-of-at-least-12-characters"
```

Then run:

```powershell
npm run db:admin
```

The password is hashed with bcrypt before storage. Remove the `BOOTSTRAP_ADMIN_*` entries from the local `.env` after the one-time setup. Never commit `.env` or use a development password in production.

To create accounts for staff, sign in as Admin and open **Account settings**. To enable doctor/nurse appointment scoping, create that role’s user first, then add a practitioner with the same email address and matching clinician role.

### Frontend/API connection

In local development, the frontend sends `/api` requests through the Vite proxy to `http://localhost:4000`. Start both the frontend and API for sign-in to work. The API health check is `http://localhost:4000/api/health`.

If the frontend and API are deployed separately, copy `apps\web\.env.example` to `apps\web\.env.local` and set `VITE_API_URL` to the backend API base URL, including `/api` (for example, `https://api.example.com/api`). Set `WEB_ORIGINS` in the backend environment to the exact frontend origin or comma-separated allowed origins (for example, `https://clinic.example.com`). Rebuild/redeploy the frontend after changing `VITE_API_URL`. Keep the frontend and API on the same site when possible so browser session cookies are not blocked as third-party cookies.

For Vercel, set the frontend project's **Root Directory** to `apps/web`. Its `vercel.json` rewrites the app's client-side routes to `index.html`; it does not deploy or proxy the Express API.

## Run ClinicFlow

Open two PowerShell terminals in the project directory.

Terminal 1:

```powershell
npm run dev:api
```

Terminal 2:

```powershell
npm run dev:web
```

Open `http://localhost:5173`. The API health check is at `http://localhost:4000/api/health`.

## Modules

- Dashboard with database-derived appointment and finance summaries
- Patients with soft archiving, search, visit history, and role-protected clinical fields
- Appointments with patient/practitioner/service assignment, status workflow, filtering, and practitioner conflict checks
- Practitioners with clinician roles, availability, account linking, and active status
- Services with prices and safe archiving
- Billing with invoice items, partial payments, balances, payment history, and printable receipt view
- Expenses with filtering, totals, and safe archiving
- Reports with date ranges and CSV export
- Secure sign-in/out, five roles, password changes, user administration, and admin audit log

Clinical consultation and vital-sign endpoints are present but do not yet have a dedicated user-facing clinical workflow. Backend authorization is enforced independently of navigation visibility.

## Validation commands

```powershell
npm run build
npm run db:migrate
```

The development database is stored at `apps\api\prisma\clinic.db`. Back it up before manual file operations. Migration changes are additive; keep prior migrations rather than deleting them.
