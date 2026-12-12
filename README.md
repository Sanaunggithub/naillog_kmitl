# Naillog

## Tech stack

- Frontend: Next.js, React, and Tailwind CSS
- Backend: NestJS, PostgreSQL, and Prisma (`backend/`)
- Planned file storage: MinIO


### Run locally

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Run with Docker

Install Docker with Docker Compose, then run this from the repository root:

```bash
test -f .env || cp .env.example .env
docker compose up -d --build
```

Open [http://localhost:3000](http://localhost:3000) for the frontend or
[http://localhost:3001/health](http://localhost:3001/health) for the backend
health check. PostgreSQL is available from the host on port `5434` by default
(user/database/password: `naillog`); the backend connects to the `db` service
on Docker's internal port `5432`. The root `.env` can override the database
credentials and `DB_HOST_PORT`.

The backend runs committed Prisma migrations on startup. Seeding is manual:

```bash
docker compose exec backend npx prisma db seed
```

Frontend integration: see the [API guide](docs/api-guide.md) and, when enabled,
the [Swagger UI](http://localhost:3001/api/docs).

Stop containers without deleting the database volume:

```bash
docker compose down
```

Remove containers and the database volume (this deletes the stored data):

```bash
docker compose down -v
```

Backups are written to the host folder `./backups`, one folder per run named
by start time and short run ID (for example `2026-12-12_21-28-36_b56f4669`),
not to a Docker volume, so `docker compose down -v` does not delete them. Set
`BACKUP_HOST_DIR` in `.env` to use another location, such as an external
drive. The folder is git-ignored and contains unencrypted patient data: do not
commit, share, or place it in a cloud-synced folder. Verify a run with
`docker compose exec backend npm run backup:verify -- <run-id>`. See
[Inspecting backups](docs/backup-inspection.md) to view photos and the
database dump.

### Build for production

```bash
cd frontend
npm run build
npm start
```

## Project structure

```text
frontend/
  src/
    app/
      (auth)/                    # Authentication routes
        page.tsx                 # Login route (/)
        forgot-password/
      system-admin/
        page.tsx                 # System admin login (/system-admin)
      hospital-admin/            # Hospital management routes
      doctor/                    # Doctor routes
      layout.tsx                 # Root layout and metadata
      globals.css                # Global styles and Tailwind directives
    features/                    # UI and logic grouped by product domain
      auth/
        components/
          AdminLoginPage.tsx     # Hospital admin login UI
      hospitals/
      staff/
      patients/
      records/
    components/
      ui/                        # Shared UI components
      layouts/                   # Shared navigation and page shells
    lib/                         # API client and frontend utilities
    types/                       # Frontend-only types
  Dockerfile                     # Production frontend image
  .dockerignore                  # Files excluded from the Docker build
  package.json
compose.yaml                     # Local frontend container
backend/                # NestJS API skeleton
docs/                   # Project documentation
```

Frontend folders are organized by role and product domain. They do not provide
access control; permissions must be enforced by the backend when it is added.
