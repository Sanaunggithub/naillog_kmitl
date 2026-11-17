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
      system-admin/              # System-wide admin routes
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
  package.json
backend/                # Planned NestJS backend
docs/                   # Project documentation
```

Frontend folders are organized by role and product domain. They do not provide
access control; permissions must be enforced by the backend when it is added.
