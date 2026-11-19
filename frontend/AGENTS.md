# Frontend Development Instructions — NailLog

## 1. Project Overview

NailLog is a multi-hospital SaaS application for managing nail-related medical records, patient information, clinical photographs, and hospital workflows.

The frontend is responsible for providing a clean, responsive, intuitive, and secure user interface for three primary user roles:

- **System Admin:** Manages the overall platform and hospitals.
- **Hospital Admin:** Manages hospital-level operations, staff, and configurations.
- **Doctor:** Manages patients, clinical records, photographs, and related workflows.

### Frontend Objectives

- Build a professional healthcare SaaS interface.
- Maintain consistent UI/UX across all application modules.
- Create reusable components.
- Keep frontend code modular and maintainable.
- Prepare the frontend for future backend integration.
- Support responsive layouts.

---

## 2. Technology Stack

Use the following technologies:

- Next.js with App Router
- React
- TypeScript
- Tailwind CSS
- shadcn/ui
- Lucide React
- React Hook Form
- Zod
- TanStack Query

Do not introduce additional libraries without a valid reason or explicit approval.

Always inspect `package.json` before assuming a dependency is available.

---

## 3. Project Structure and Organization

The frontend project is still evolving. Its folder structure is not considered final.

### Guidelines

- Follow the existing project structure and conventions.
- Inspect the current directory structure before creating new files or directories.
- Do not assume a predefined folder structure.
- Do not reorganize existing directories without explicit approval.
- Organize code logically based on features and responsibilities.
- Keep feature-specific components and logic grouped together where appropriate.
- Separate shared components from feature-specific components.
- Avoid creating unnecessary directories.
- When introducing a new organizational pattern, explain its purpose and maintain consistency with the existing codebase.

**Important:** The existing implementation is the source of truth for folder organization. Do not force the project into a predefined structure.

---

## 4. Next.js Development Rules

### App Router

- Use Next.js App Router.
- Keep route pages inside `src/app/`.
- Use route groups to organize role-specific layouts.
- Use `layout.tsx` for shared layouts.
- Use `loading.tsx` and `error.tsx` when appropriate.
- Use Next.js navigation utilities instead of manually manipulating browser history.

### Server and Client Components

- Use Server Components by default.
- Add `"use client"` only when client-side functionality is necessary.
- Client Components should be used for interactive forms, dropdowns, modals, stateful controls, and browser APIs.
- Avoid unnecessarily converting entire pages into Client Components.
- Keep client-side state as close as possible to the components that need it.

### Routing

Keep role-specific routes separated.

Example:

```text
app/
├── (system-admin)/
│   └── system-admin/
│       ├── dashboard/
│       ├── hospitals/
│       └── users/
│
├── (hospital-admin)/
│   └── hospital/
│       ├── dashboard/
│       ├── doctors/
│       └── settings/
│
└── (doctor)/
    └── doctor/
        ├── dashboard/
        ├── patients/
        └── photo-logs/
```

Route groups do not automatically create URL segments. Keep URLs explicit and consistent.

Do not mix pages belonging to different roles.

---

## 5. UI/UX Design Guidelines

NailLog is a healthcare SaaS product. The interface must feel professional, trustworthy, clean, and easy to navigate.

### Design Principles

- Prefer clean and minimal interfaces.
- Maintain consistent spacing and alignment.
- Avoid unnecessary visual elements.
- Use clear visual hierarchy.
- Use consistent typography.
- Keep forms easy to understand.
- Make important actions visually distinguishable.
- Provide clear feedback for user interactions.
- Avoid excessive animations and decorative effects.

### Layout Guidelines

- Use consistent page containers.
- Maintain consistent sidebar and header layouts.
- Use reusable page headers.
- Keep content sections logically organized.
- Ensure layouts work on desktop, tablet, and mobile.
- Avoid unnecessary horizontal scrolling.

### Color and Typography

- Follow the existing project design system.
- Reuse established CSS variables and Tailwind theme tokens.
- Avoid hardcoding colors throughout components.
- Use consistent font sizes and font weights.
- Maintain sufficient color contrast.
- Use semantic colors for success, warning, error, and informational states.

Do not create a new color system without checking the existing one.

---

## 6. Component Development

### Reusable Components

Before creating a new component:

1. Check whether an existing component already provides the required functionality.
2. Check whether the component can be extended.
3. Create a new reusable component only when appropriate.

### Component Rules

- Use functional React components.
- Use TypeScript interfaces or types for component props.
- Avoid unnecessary prop complexity.
- Keep components focused on one responsibility.
- Extract repeated UI patterns.
- Avoid excessively large components.
- Do not duplicate the same UI implementation across different roles.

### Naming Conventions

- Components: `PascalCase`
- Hooks: `useCamelCase`
- Functions and variables: `camelCase`
- Constants: `UPPER_SNAKE_CASE`
- Types and interfaces: `PascalCase`
- Component files: `kebab-case.tsx` where consistent with existing conventions.

Example:

```tsx
interface PatientCardProps {
  patientName: string;
  patientId: string;
}

export function PatientCard({
  patientName,
  patientId,
}: PatientCardProps) {
  return (
    <div>
      <h3>{patientName}</h3>
      <p>{patientId}</p>
    </div>
  );
}
```

---

## 7. shadcn/ui and Tailwind CSS

### shadcn/ui

Use shadcn/ui as the primary source for standard UI primitives.

Examples:

- Button
- Input
- Label
- Dialog
- Dropdown Menu
- Select
- Table
- Card
- Tabs
- Sheet
- Alert Dialog
- Popover
- Form

Guidelines:

- Reuse existing shadcn/ui components.
- Customize components through supported variants and Tailwind classes.
- Keep shared UI primitives inside `components/ui/`.
- Do not recreate standard UI components unnecessarily.

### Tailwind CSS

- Use Tailwind utility classes for styling.
- Follow consistent spacing conventions.
- Avoid excessive custom CSS.
- Extract repeated styling into reusable components or appropriate utilities.
- Use responsive utility classes.
- Avoid inline styles unless dynamic styling requires them.

---

## 8. Forms and Validation

Use React Hook Form and Zod for form management and validation.

### Rules

- Define validation schemas using Zod.
- Keep complex schemas separate from UI components.
- Use reusable form fields when appropriate.
- Show clear validation messages.
- Handle submission states.
- Prevent accidental duplicate submissions.
- Provide success and error feedback.

Example:

```tsx
const patientSchema = z.object({
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string().min(1, "Last name is required"),
});

type PatientFormValues = z.infer<typeof patientSchema>;
```

Do not duplicate validation rules between components.

---

## 9. State Management and Data Fetching

### Local State

Use React state for simple local UI interactions.

Examples:

- Modal visibility
- Dropdown state
- Selected tabs
- Temporary form state

### Server State

Use TanStack Query for server-state management when appropriate.

- Keep API requests outside page components.
- Separate API service functions from UI components.
- Use query keys consistently.
- Handle loading, error, and empty states.
- Invalidate relevant queries after mutations.
- Avoid unnecessary repeated requests.

### Global State

Do not introduce a global state management library unless the application genuinely requires it.

Prefer local state and React Context for suitable shared UI state.

---

## 10. Mock Data and API Integration

The current development phase focuses on frontend implementation. Some pages may use mock data until the backend is ready.

### Mock Data Rules

- Keep mock data separate from UI components when appropriate.
- Use realistic and consistent sample data.
- Use TypeScript types for mock data.
- Avoid hardcoding large datasets inside page components.
- Keep mock implementations separate from actual API implementations.

### API Preparation

- Prepare frontend services for future NestJS backend integration.
- Keep API communication separate from UI components.
- Do not invent API endpoints or request/response contracts.
- Do not assume backend functionality already exists.
- Do not mix mock and production API logic.
- Do not implement real authentication unless explicitly requested.
- Follow existing API conventions when they become available.

## 11. Docker Guidelines

Docker is used for both frontend development and production deployment.

### Existing Docker Architecture

The frontend has a production-oriented multi-stage Dockerfile:

`frontend/Dockerfile`

The root `docker-compose.yml` currently defines the frontend service:

```yaml
services:
  frontend:
    build:
      context: ./frontend
      dockerfile: Dockerfile
    ports:
      - "3000:3000"
    restart: unless-stopped
```

### Production Docker

The existing production Dockerfile uses:

- Node.js 24 Alpine.
- Multi-stage builds.
- `npm ci` for dependency installation.
- Next.js standalone output.
- A non-root runtime user.
- Port 3000.
- `NODE_ENV=production`.

Rules:

- Preserve the existing production Dockerfile.
- Maintain `output: "standalone"` in `next.config.ts`.
- Copy `.next/standalone` and `.next/static` into the runtime image.
- Include `public/` when it exists.
- Do not run the development server in production.
- Do not run the production container as root.

### Development Docker

Development Docker must support:

- Next.js development server.
- Hot reloading.
- Source-code synchronization.
- Container-based dependency installation.
- Port 3000.
- Binding to `0.0.0.0`.

Rules:

- Keep development configuration separate from production.
- Do not compromise the production Dockerfile to support development.
- Use appropriate volumes for source code and dependencies.
- Ensure mounted source files do not overwrite container dependencies.
- Do not run `npm run build` as the normal development startup command.

### Docker Compose

- The root Compose file currently represents the production frontend setup.
- Use a separate development Compose override or configuration when necessary.
- Inspect existing Compose files before modifying them.
- Avoid duplicate services and conflicting port mappings.
- Keep shared infrastructure configuration in the repository root.

### Container Architecture

Each application service must run in its own container.

Expected services:

- Frontend: Next.js
- Backend: NestJS
- Database: PostgreSQL
- Object storage: MinIO

Rules:

- Never install PostgreSQL inside the frontend container.
- Never put backend business logic inside the frontend container.
- Use Docker service names for container-to-container communication.
- Never use `localhost` to access another container from inside a container.
- Browser-side API requests must use URLs accessible from the user's browser.

### Environment Variables

- Use environment variables for environment-specific configuration.
- Never commit `.env` files.
- Maintain `.env.example` where appropriate.
- Remember that `NEXT_PUBLIC_` variables are exposed to the browser.
- Never expose private credentials through frontend environment variables.
- Distinguish build-time and runtime environment variables.

### Docker Safety

- Never remove Docker volumes without explicit approval.
- Never execute `docker compose down -v` without explicit approval.
- Do not change existing ports without checking dependencies.
- Do not modify production configuration to solve development-only problems.
- Explain Docker configuration changes before implementing architectural modifications.

## 12. GitHub Copilot Working Rules

### Before Implementation

1. Understand the task requirements.
2. Inspect the existing project structure.
3. Read relevant components, pages, and configuration files.
4. Identify existing reusable components.
5. Check installed dependencies before introducing new ones.
6. Follow existing naming and coding conventions.

### During Implementation

1. Implement only the requested functionality.
2. Reuse existing components and utilities.
3. Avoid unnecessary architectural changes.
4. Do not create duplicate implementations.
5. Do not modify unrelated files.
6. Do not invent backend functionality or API contracts.
7. Ask for clarification when requirements are ambiguous.

### After Implementation

1. Summarize created and modified files.
2. Explain important implementation decisions.
3. Report any dependencies added.
4. Run relevant linting and tests.
5. Report any remaining issues or incomplete functionality.

### General Rule

The existing codebase and approved project documentation are the source of truth. Never assume an architecture, folder structure, dependency, or implementation that has not been established.