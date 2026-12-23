# ClinicFlow implementation status

## Implemented

- React/Vite shell and eight role-aware clinic modules.
- Express API with SQLite/Prisma persistence and versioned initial migration.
- bcrypt password hashing, opaque hashed session tokens, HTTP-only same-site cookies, and backend role authorization.
- Patient privacy boundaries, practitioner assignment scoping, appointment overlap checks, and audit events.
- Invoice totals and partial payments represented as integer cents.
- Date-filtered reports and CSV export.

## Remaining work

- Dedicated clinical encounter and vital-sign user interface (the protected API endpoints exist).
- Automated Vitest, React Testing Library, and Supertest suites.
- Full accessibility and responsive-device review.
- Deployment hardening, HTTPS, backup/restore procedures, and production security review.

Do not treat the current local scaffold as a production deployment without completing the remaining security and operational work.
