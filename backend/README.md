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
serving the Next.js application. MinIO and SMTP values are included for future
modules; this skeleton does not connect to those services yet.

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

Run the schema acceptance tests against an isolated database after applying
migrations. Set `DATABASE_URL` in the process environment to the test database;
do not point the suite at production or shared data:

```bash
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

The application includes empty modules for authentication, users, invitations,
hospitals, consent, patients, photo logs, media, audit, and backup. The health
endpoint and Prisma connection service are infrastructure only; no domain
business logic has been added.
