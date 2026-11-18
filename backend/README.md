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
cp .env.example .env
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

The initial Prisma schema intentionally has no domain models. When adding the
first model, create a migration with:

```bash
npx prisma migrate dev --name init
```

For subsequent schema changes, use a descriptive migration name. To apply
committed migrations in a deployment, run:

```bash
npx prisma migrate deploy
```

## Docker

Build the image from this directory:

```bash
docker build -t naillog-backend .
```

Run it with your local environment file:

```bash
docker run --rm --env-file .env -p 3001:3001 naillog-backend
```

The runtime image runs as a non-root user. PostgreSQL must be reachable at the
host specified by `DATABASE_URL`.

## Modules

The application includes empty modules for authentication, users, invitations,
hospitals, consent, patients, photo logs, media, audit, and backup. The health
endpoint and Prisma connection service are infrastructure only; no domain
business logic has been added.
