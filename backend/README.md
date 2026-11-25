# Naillog backend

NestJS API skeleton for the Naillog modular monolith. PostgreSQL access is
provided by Prisma; schema changes are applied with Prisma migrations (never
`prisma db push`).

## Requirements

- Node.js 20+
- npm
- PostgreSQL

## Install and configure

```bash
cd backend
npm ci
test -f .env || cp .env.example .env
```

Set `DATABASE_URL` to your PostgreSQL connection string and replace
`JWT_SECRET` with a long, random value. Configure `FRONTEND_URL` to the URL
serving the Next.js application. The media module connects to MinIO using
`MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, and `MINIO_BUCKET`.

## Run locally

```bash
npm run start:dev
```

The API listens on `http://localhost:3001` by default. `GET /health` runs a
database query and returns `{ "status": "ok" }` when PostgreSQL is reachable.
It returns HTTP 503 when the database check fails.

## API versioning

Resource endpoints use the `/api/v1/` prefix, for example
`/api/v1/patients`. Controllers declare only their resource path; the global
prefix and default version are configured in the application bootstrap. The
health check remains unversioned at `/health`.

- Non-breaking changes, such as adding an optional field or a new endpoint,
  stay in v1.
- Breaking changes, such as removing or renaming a field or changing existing
  behavior, go in a new version. Keep the old version available until the
  frontend has migrated.

The Prisma schema is in `prisma/schema.prisma`; the professor-approved schema
source is [`docs/naillog_20261119.dbml`](../docs/naillog_20261119.dbml).
PostgreSQL-specific partial indexes, checks, and triggers live in the initial
migration under `prisma/migrations/`. The DBML does not define a separate
`access_logs` table; exports and prints are represented by audit actions pending
resolution of the BR-09 conflict.

```bash
npm run db:migrate
npm run db:seed
```

The seed is idempotent and creates development-only accounts using the
password `Password123`. Never use these accounts or password outside a local
development database.

## Authentication

Authentication routes are globally versioned under `/api/v1/auth`:

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/v1/auth/system-admin/login` | System admin email and password |
| POST | `/api/v1/auth/hospital-admin/login` | Hospital admin email or identity document |
| POST | `/api/v1/auth/app/login` | Doctor/staff email, identity document, or doctor license |
| POST | `/api/v1/auth/select-hospital` | Complete a multi-hospital login |
| POST | `/api/v1/auth/refresh` | Rotate the refresh token |
| POST | `/api/v1/auth/logout` | Revoke the current session |
| GET | `/api/v1/auth/me` | Return the authenticated user's safe profile |
| POST | `/api/v1/auth/change-password` | Change password and revoke sessions |

Access and refresh tokens are sent only as `HttpOnly`, `SameSite=Lax` cookies.
The access cookie expires with the configured `JWT_ACCESS_TTL` (15 minutes by
default). The refresh cookie is scoped to the auth route. With
`keepLoggedIn=true`, it persists for up to 30 days; otherwise it is a browser
session cookie and expires after 30 minutes of inactivity. Set `COOKIE_SECURE`
to `true` when serving the application over HTTPS. Browser clients must send
credentials and use the explicit `FRONTEND_URL` CORS origin.
During hospital selection, a separate five-minute, HTTP-only binding cookie
ties the signed login ticket to the browser and interface.

## Patients and consent

These routes use the active hospital from the authenticated request context;
they do not accept a hospital ID from callers. System administrators cannot
access patient or consent resources. Doctor and hospital-staff roles can create
and edit patients, while only hospital administrators can soft-delete or
restore them.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/v1/consent/current` | Get the current hospital's published consent in Thai and English |
| POST | `/api/v1/patients` | Create a patient; doctor/staff must include signed consent |
| GET | `/api/v1/patients` | Search and cursor-page patients |
| GET | `/api/v1/patients/:id` | Get patient details; writes a VIEW audit entry |
| PATCH | `/api/v1/patients/:id` | Update patient fields using `expectedUpdatedAt` |
| DELETE | `/api/v1/patients/:id` | Soft-delete a patient (hospital admin only) |
| POST | `/api/v1/patients/:id/restore` | Restore a patient (hospital admin only) |
| GET | `/api/v1/patients/:id/consent` | Get the consent snapshot and a five-minute signature URL |
| POST | `/api/v1/patients/:id/consent` | Record a signed consent |
| POST | `/api/v1/patients/:id/consent/withdraw` | Withdraw consent without deleting existing photos |

Patient creation and consent capture write their business and audit rows in one
Prisma transaction. Hospital admins may create patients without consent; those
patients remain pending and cannot pass the photo-capture consent check.
Published consent text is copied into each signed consent record. Signature
images are stored in MinIO; only the object key is stored in PostgreSQL.

## MinIO

The root `compose.yaml` starts MinIO with a persistent named volume, readiness
health check, and console on port `9001`. Set `MINIO_ROOT_USER`,
`MINIO_ROOT_PASSWORD`, `MINIO_BUCKET`, and optionally `MINIO_HOST_PORT` in the
root `.env` file. The backend container connects to MinIO at
`http://minio:9000`; do not expose object keys in API responses. The signature
GET link returned by the consent endpoint expires after five minutes.

`JWT_SECRET` and `NATIONAL_ID_HASH_KEY` must each be long, random secrets. Keep
`NATIONAL_ID_HASH_KEY` stable: changing it makes existing identity-document
hashes unsearchable unless the hashes are recomputed. Never commit production
secrets.

The development seed creates these test-only logins (password `Password123`):

| Interface | Email | Other supported identifier |
|---|---|---|
| System admin | `sysadmin@naillog.test` | Email only |
| Hospital admin | `admin-a@naillog.test` | `SEED-ADMIN-A-ID` |
| Clinical app | `doctor-a@naillog.test` | `SEED-DOCTOR-A-ID`, license `SEED-LICENSE-A` |
| Clinical app | `staff-a@naillog.test` | `SEED-STAFF-A-ID` |
| Clinical app | `multi-a@naillog.test` or `multi-b@naillog.test` | `SEED-MULTI-ID`, license `SEED-MULTI-LICENSE` |

The multi-hospital account must choose Hospital A or B in the clinical app.
The disabled seed account is `disabled@naillog.test` and cannot log in.

### Patient-data query scoping

Every query for patient data must take `hospitalId` from the context, never
from the request body or URL. Protected handlers obtain this context with
`@CurrentContext()`; system-admin sessions have no hospital context.

### How to write an audit entry from another module

Build the actor and request metadata from the authenticated request context, then
write the business change and audit row through the same Prisma transaction.
This keeps the audit entry and business change atomic (BR-09).

```typescript
const auditContext = buildAuditContext(context, request);

await prisma.$transaction(async (tx) => {
  const patient = await tx.patient.create({ data: patientData });
  await audit.record(
    {
      ...auditContext,
      action: AuditAction.CREATED,
      itemType: AuditItemType.PATIENT,
      itemId: patient.id,
      patientId: patient.id,
    },
    tx,
  );
});
```

`AuditService` is exported globally by `AuditModule`. It validates actor and
hospital context before writing. Audit rows are append-only; do not add update
or delete operations. `diffObjects` creates old/new change payloads while
redacting passwords, tokens, secrets, identity numbers, signatures, and hashes.
This module provides write support only; read/list/export access is not
implemented here.

For a schema change, edit `prisma/schema.prisma`, create a migration, inspect
it, and add any PostgreSQL-only SQL before applying it. New installations use:

```bash
npx prisma migrate dev --create-only --name init
# Add the required PostgreSQL-only SQL to the generated migration.
npx prisma migrate reset
```

For later changes, generate and apply a migration with:

```bash
npx prisma migrate dev --name descriptive_change
```

`migrate reset` is destructive. Only use it with a disposable local development
database, and review the DBML notes before adding non-Prisma constraints.

For deployment, apply only committed migrations with:

```bash
npm run db:migrate:deploy
```

`npm run db:reset` drops and recreates the schema, reapplies migrations, and
runs the seed. It is destructive: verify `DATABASE_URL` points to a disposable
development or test database before using it.

Run the schema and authentication acceptance tests against a dedicated,
disposable PostgreSQL database whose name contains `test`. The e2e setup
requires `TEST_DATABASE_URL` and sets `DATABASE_URL` from it; the ordinary
development `DATABASE_URL` is never used by the suite. Apply migrations and
seed only that test database before running:

```bash
export TEST_DATABASE_URL='postgresql://USER:PASSWORD@HOST:PORT/naillog_test?schema=public'
export DATABASE_URL="$TEST_DATABASE_URL"
npx prisma migrate deploy
npx prisma db seed
npm run test:e2e -- --runInBand
```

The schema diagram is in [`docs/er-diagram.md`](../docs/er-diagram.md).

## Docker Compose

Run these commands from the repository root. Create the Compose environment
file from the development defaults if you do not already have one:

```bash
test -f .env || cp .env.example .env
docker compose up -d --build
```

Compose starts PostgreSQL and waits for it to become healthy. The backend
applies committed Prisma migrations before starting the API; it does not seed
the database automatically. Seed it explicitly when needed:

```bash
docker compose exec backend npx prisma db seed
```

The database is published on host port `5434` by default, with user, password,
and database name from the root `.env`. A host application can connect with
`postgresql://naillog:naillog@127.0.0.1:5434/naillog?schema=public`; change
these values if you customized the root `.env`.

Stop the services while keeping PostgreSQL data:

```bash
docker compose down
```

To delete the database volume and all stored data as well:

```bash
docker compose down -v
```

For running the backend directly on the host instead, use `backend/.env.example`
as the starting point for `backend/.env`; its database URL connects to
`127.0.0.1:5434`.

## Modules

Authentication and user lookup/session authorization are implemented in the
`auth` and `users` modules. Audit writes and authentication event listeners are
implemented in the `audit` module. Invitations, hospitals, consent, patients,
photo logs, media, and backup modules remain future work.
