# ClinicFlow project structure

- `apps/web`: React, TypeScript, Vite, Tailwind, React Router, TanStack Query, and feature pages.
- `apps/api`: Express REST API, authentication middleware, role checks, validation, audit logging, and Prisma client.
- `apps/api/prisma/schema.prisma`: SQLite data model for user/session, clinic operations, clinical records, billing, and audit history.
- `apps/api/prisma/migrations`: Versioned database migrations.
- `packages/shared`: Shared TypeScript types.
- `docs`: Project documentation.

The browser uses an HTTP-only same-site session cookie and calls the API through Vite's `/api` development proxy. Passwords are bcrypt-hashed. Database writes use Prisma and preserve billing values as integer cents.

API routes are grouped by concern under `apps/api/src/routes`. Frontend screens and auth state are grouped under `apps/web/src/features`; shared layout and UI parts live under `apps/web/src/components`.

The backend has consultation and vital-sign endpoints. A dedicated clinical workflow page, dedicated queue/calendar views, and automated test suites are not yet implemented.
