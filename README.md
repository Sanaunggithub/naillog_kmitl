# Naillog

## Tech stack

- Frontend: Next.js, React, and Tailwind CSS
- Planned backend: NestJS
- Planned database: PostgreSQL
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
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000). Stop the container with
`Ctrl+C`, or run `docker compose down` in another terminal.

The Docker image uses a production Next.js standalone build and runs as a
non-root user. Docker currently runs only the frontend; backend, PostgreSQL,
and MinIO services can be added when those applications are implemented.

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
backend/                # Planned NestJS backend
docs/                   # Project documentation
```

Frontend folders are organized by role and product domain. They do not provide
access control; permissions must be enforced by the backend when it is added.
