# Naillog: Project Context for Claude

> Read this file first in every new session. Keep it updated (see "Status" at the bottom).

## What this project is
Naillog is a web app for hospitals to capture, organise, review and compare photos of patients' fingernails and toenails over time. It is used by real doctors, so correctness, data separation and auditability matter more than speed.

University project (KMITL), team of three:
- Two teammates: UI (Next.js)
- Me (An): backend (NestJS). I write prompts/specs with Claude, GitHub Copilot generates code, I review and run it.

Source of truth for requirements: "Naillog User Functional Requirements, Draft 0.4" (IDs like FR-AUTH-03, BR-02, NFR-03). Cite these IDs in code comments, tests and PRs.

Repo: https://github.com/Sanaunggithub/naillog_kmitl.git (default branch: `dev`)

## Tech stack
- Frontend: Next.js (teammates)
- Backend: NestJS (TypeScript), in `backend/`
- Database: PostgreSQL with Prisma; use real migrations, never auto-sync
- File storage: MinIO (store only object keys in the DB; serve photos via short-lived presigned URLs)
- Email: SMTP (Mailpit in dev)
- Docker + Docker Compose (db, minio, mailpit, backend, frontend)
- Testing: Jest + Supertest against real PostgreSQL; Playwright E2E (thin critical-path layer, grows later)

## Architecture decision
**Modular monolith**, not microservices. One NestJS app with bounded modules. Reasons: solo backend dev, tightly coupled domain, audit log must be written in the same DB transaction as the change, scale is small, search is in-database.

Modules: `auth`, `users`, `invitations`, `system-admin`, `hospital-admin`, `hospitals`, `consent`, `patients`, `photo-logs`, `media`, `audit`, `backup`, (later) `search`, `notifications`.

Rules:
- Modules talk through exported services, never by touching each other's tables.
- A hospital-context guard resolves `{userId, hospitalId, role}` from the session on every request. Repositories always filter by `hospital_id` (BR-02, NFR-03).
- Audit entries are written inside the same transaction as the change.
- Use NestJS events for loose coupling (e.g. photos saved leads to thumbnails).
- Heavy work (thumbnails, HEIC, ZIP, PDF) can later move to a BullMQ worker from the same codebase.
- API is versioned by URI: /api/v1/... (global prefix "api", default version "1").
  /health is unversioned. Breaking changes go in a new version; v1 stays until
  the frontend migrates.

  
## Domain summary
Roles: **System admin** (global), **Hospital admin**, **Hospital staff**, **Doctor** (per hospital). A user has one account and may hold several roles at several hospitals. Hospital admin/staff/doctor must belong to at least one hospital. Doctor and Staff have identical rights over patient records.

Three separate login pages/URLs: system admin web, hospital admin web, clinical app (doctors and staff). After login, a multi-hospital user picks a hospital; users can switch hospital/role later. Choosing Hospital admin in the app opens the admin web already signed in. System admin cannot switch from the app.

Login identifiers:
- System admin: email + password
- Hospital admin: any of their emails or national ID/passport + password
- Doctor/Staff app: any email, national ID/passport, or medical license (license for Doctors only) + password

Personal info: global fields (name, title, gender, phone, national ID/passport, license, password) vs per-hospital field (email). System admin has one email.

## Key business rules (do not break)
- BR-02: patient records belong to exactly one hospital, never shared. Users see only the current hospital's patients. System admins never see patient records.
- BR-03: every active hospital keeps at least one hospital admin; system keeps at least one active system admin.
- BR-04: hospital admins cannot see or change a user's emails at other hospitals.
- BR-05: no two ACTIVE users share email, national ID/passport or license (partial unique indexes `WHERE status='active'`). Duplicate errors must not reveal who holds the value.
- BR-06: tags and hidden patients are personal, per user per hospital.
- BR-07: soft delete everywhere (patients, logs, photos, notes, hospitals). Doctors/staff can soft delete logs, photos, notes. Only hospital admin soft deletes/restores patients and restores items. Only system admin soft deletes hospitals.
- BR-09: every admin change and every patient/record change goes to the append-only audit log (user, role, hospital, time, old/new values, IP/device). App DB user has no UPDATE/DELETE on it. Views/prints/exports go to a separate access log.
- BR-10: no photo capture without valid, non-withdrawn consent.
- BR-12: HN unique within a hospital; may repeat across hospitals.
- BR-15: invitation-only sign-up (single-use link, 7 days, resend/revoke).
- BR-16: timestamps stored as UTC `timestamptz`, displayed Asia/Bangkok.
- BR-17: each hospital has its own consent statement (Thai + English), versioned Draft/Published/Superseded; published versions are locked; no patients can be added until one is published.

Auth security: lockout after 5 failures in 15 min, generic failure messages, reset links valid 30 min, password min 8 chars with letters and numbers, sessions end 24 hours after login, or 3 days with keep-me-logged-in (fixed from login, no idle timeout; team decision 2026-12-13, replaces the 30-day/30-minute rule).

## Core entities (for schema)
The professor-approved schema source is [`docs/naillog_20261119.dbml`](docs/naillog_20261119.dbml). Its entities are `hospitals`, `consent_statement_versions`, `consent_statement_translations`, `users`, `user_email_addresses`, `email_change_requests`, `system_admin_grants`, `hospital_memberships`, `membership_roles`, `invitations`, `invitation_roles`, `user_sessions`, `password_reset_tokens`, `login_attempts`, `two_step_recovery_codes`, `user_hospital_preferences`, `user_tags`, `user_tag_assignments`, `user_hidden_patients`, `user_notifications`, `patients`, `patient_photos`, `patient_diagnosis_history`, `patient_consents`, `photo_logs`, `photos`, `notes`, `note_versions`, `audit_logs`, `backup_runs`, `backup_artifacts`, `backup_retention_policies`, and `backup_notifications`.

## Git workflow
- Branches: `main` (stable), `dev` (integration, default), `feature/*` (one per task). Never commit directly to `main` or `dev`.
- Every task: GitHub Issue (label `feature`, assigned) -> branch from up-to-date `dev` -> small commits -> push -> PR into `dev` with `Closes #N`.
- Commit style: `feat(backend): ...`, `fix(backend): ...`, `test(backend): ...`, `docs: ...`.
- Teammate used `feat/` once; we agreed (or should agree) on `feature/`.
- Never commit `.env` or `node_modules`; commit `.env.example`.

## Planned issues and branches
| # | Issue | Branch |
|---|---|---|
| 1 | Backend project setup (NestJS, PostgreSQL, Dockerfile) | `feature/backend-project-setup` |
| 2 | Database schema, migrations, seed data | `feature/database-schema-migrations` |
| 3 | Auth, sessions, hospital/role switching | `feature/auth-api` |
| 4 | Audit log module | `feature/audit-log-module` |
| 5 | Invitations and sign-up API | `feature/invitations-api` |
| 6 | System admin API (hospitals, users, admin roles, backup) | `feature/system-admin-api` |
| 7 | Hospital admin API (users, roles, patients, consent statements) | `feature/hospital-admin-api` |
| 8 | Clinical API: patients and consent | `feature/clinical-patients-consent-api` |
| 9 | Clinical API: photo logs, photos, notes | `feature/clinical-photo-logs-api` |

## Testing approach
Write tests as each module is finished. Highest value: backend integration tests on a real test Postgres covering hospital isolation, permission matrix, uniqueness among active users, HN rule, audit entries on changes, last-admin protection, consent gating, invitation rules. Unit-test only real logic (consent versions, 4-hour log grouping, Thai ID check digit). Playwright: a few critical paths only until UI stabilises (login/choose hospital, accept invite, add patient + consent, capture photo, admin soft delete/restore). Ask UI teammates for `data-testid` attributes. CI (GitHub Actions) runs lint and tests on every PR.

## How to work with me (An)
- I give Claude the task; Claude writes the GitHub issue text, branch name, and a ready-to-paste Copilot prompt that references FR/BR IDs.
- Give exact git commands and explain steps simply; I'm a student doing this for the first time in a team workflow.
- Prefer concrete, copy-pasteable output. Point out risks (security, data isolation) before they become bugs.

## Status (update as we go)
- [x] Decided: modular monolith, NestJS + PostgreSQL + MinIO, Docker Compose, test-while-building
- [x] Repo cloned; branches: `dev`, `feat/create-system-admin-login-page` (teammate's UI)
- [x] Backend project skeleton created in `backend/` with Prisma and a database-aware health endpoint
- [ ] Issue 1 created in GitHub
- [x] Issue 2 database schema, initial migration, idempotent development seed, and schema acceptance tests implemented
- [x] Issue 13 schema, initial migration, seed, acceptance tests, and ER diagram aligned with the professor-approved DBML
- [x] Authentication part 1: login, hospital selection, sessions, guards, context, password change, and e2e coverage
- [x] Authentication context switching and shared 15-minute lockout across all login interfaces, with transactional auditing, lockout email notices, and dedicated PostgreSQL e2e coverage (FR-AUTH-09/FR-AUTH-06/FR-CTX-06; BR-09; no schema changes)
- [x] Password-reset requests and redemption with generic responses, hashed 30-minute tokens, account/IP throttling, transactional audit/session revocation, and lockout clearing; app-to-hospital-admin handoff with 60-second single-use codes, role/session revalidation, cookie parity, and PostgreSQL e2e coverage (FR-AUTH-09/FR-CTX-05; no schema changes; in-memory handoff is single-instance)
- [x] Audit log module: append-only writes, auth event auditing, sensitive diff redaction, and PostgreSQL e2e coverage (BR-09)
- [x] Clinical photo upload, photo logs, and gallery with consent gating, hospital isolation, idempotency, short-lived media URLs, and transactional auditing (BR-02/09/10/11; FR-OFF-01/FR-SAVE-03/FR-SAVE-04/FR-LOG/FR-GAL)
- [x] Clinical photo/log corrections and soft deletes, hospital-admin restore and recently-deleted listing, note creation/editing with immutable version history, and transactional audit diffs; no schema changes (BR-02/07/08/09; FR-NOTE-06)
- [x] Invitation API for system and hospital admins: context-scoped roles/interfaces, hashed seven-day tokens, SMTP/console email, replace/resend/revoke, cursor lists, transactional audits, and PostgreSQL e2e coverage; no schema changes (BR-09/15; FR-INV-09)
- [x] Public invitation preview and new/existing-account acceptance: token-state errors, flow checks, identity validation/encryption, terms capture, transactional access/audit writes, and PostgreSQL e2e coverage; no schema changes (BR-05/09/15; FR-INV-06/08/10)
- [x] System-admin hospitals, users, roles, account disable/enable, and filtered audit-log API with transactional audit writes, identifier-safe search, patient-log redaction, last-admin protections, and PostgreSQL e2e coverage; no schema changes (BR-03/05/09; FR-SAL-02)
- [x] Hospital-admin user/profile and role management, consent statement versioning, hospital settings, and scoped audit-log API with transactional audits and PostgreSQL e2e coverage; no schema changes (BR-04/05/07/09/17; FR-HAU-05)
- [x] My-account and hospital-preferences APIs, confirmed hospital email changes, masked identity responses, role-gated profile fields, generic active-user uniqueness, transactional audit diffs, and PostgreSQL e2e coverage; no schema changes (BR-04/05/09; FR-SET-03/06/07/09, FR-PI-07/08)
- [x] Personal patient tags and hidden-patient APIs with composite user/hospital scoping, patient list/detail personal markers and filters, and PostgreSQL e2e coverage; no schema or audit changes (BR-02/06; FR-PV-02)
- [x] Clinical photo-log calendar grouped in the current user's timezone, with day details, personal hidden/tag filters, and patient-scoped cursor audit history; PostgreSQL HTTP e2e coverage, no schema changes (BR-02/06/07/16; FR-HIST)
- [x] Patient profile photo history/current photo upload and soft delete, diagnosis label history, current diagnosis/photo URLs, and recently viewed patients from existing VIEW audits; transactional audit coverage and PostgreSQL e2e tests, no schema changes (BR-02/07/09)
- [x] Signed consent document with exact stored text, five-minute signature URL, print/export audit events, and hospital-scoped access log; dedicated PostgreSQL E2E coverage, no schema changes (FR-CON-11; BR-02/09)
- [x] ORM choice: Prisma
- [x] Docker Compose services for PostgreSQL, MinIO, Mailpit, backend, and frontend; backend SMTP uses Mailpit
- [x] Global hospital-scoped search filters and sorting, searchable photo position/imaging mode, log date and patient DOB, ISO/Thai/named-month and Buddhist Era dates, patient-scoped log/note search with 404 isolation, filter/date/sort E2E coverage, and an isolated 10k-patient/100k-note performance harness (FR-SRCH-01/02/03/04/05/06/07/08/09; no development/test database access)
- [x] In-app notifications and unread/read APIs, role/profile/account/note event hooks in their source transactions, post-commit best-effort email, per-type channel preferences, clinical-data denylist coverage, and PostgreSQL E2E tests (FR-NOT-01/02/03; FR-PI-09; no schema changes)
- [x] Hospital- and system-admin audit CSV exports with shared list filters, hospital/platform scoping, streamed RFC 4180 output, BOM and injection protection, patient-data redaction for system admins, configurable row cap, export audit metadata, and PostgreSQL E2E coverage (BR-02/09; no schema changes)
- [x] System backup runner for PostgreSQL 16 dumps and streamed MinIO object copies, persisted run/artifact history, startup crash recovery, advisory-lock concurrency, configurable Asia/Bangkok schedule, system-admin start/history/detail API, PostgreSQL E2E coverage, and Docker backup volume (FR-SAB-01/02/05; no schema changes)
- [x] Backup scheduled-failure emails and delivery records, daily/monthly retention and audited system-admin policies, per-object SHA-256 manifests, temporary-database restore verification, and hosting restore runbook (FR-SAB-03/04/05; no schema changes; backups are unencrypted).
- [x] OpenAPI documentation for public invitations, system and hospital administration, backup and retention, audit CSV exports, access logs, and health; generated alongside the existing common and clinical documentation, with no API behavior changes.
- [x] Hospital-scoped signed-consent, patient-summary, filtered photo and side-by-side comparison PDF reports with exact stored consent text, Thai Sarabun fonts, per-page headers/footers, stored photo crop/rotation processing, image placeholders/downscaling, configurable resource limits, pre-delivery EXPORT auditing with safe photo/log/note counts, and PostgreSQL E2E coverage; no schema changes (FR-PRT-01/02/FR-CON-11; BR-02/06/07/09).
- [x] Current-hospital upload activity with Asia/Bangkok day boundaries and observed upload-status counts, plus streaming original-photo ZIP exports with preflight file/byte limits, ASCII filenames, CSV manifest, count-only EXPORT auditing, and PostgreSQL E2E coverage; offline pending/failed uploads remain on-device; no schema changes (FR-SET-05/FR-PRT-03; BR-02/07/09).
- [x] Server-side authorization for all `/doctor/*` routes using the active backend session context; only users with the `doctor` role in the clinical app can access these pages.
- [x] Production release hardening: aggregate production environment validation with secret-safe errors and backup warnings, production seed refusal, Helmet/proxy trust configuration, one-time transactional bootstrap-admin CLI with audit entry, PostgreSQL e2e coverage, and deployment documentation (no schema changes).
- [x] Server-side authorization for all `/system-admin/*` routes using the active backend session context; only users with the `system_admin` role in the `system_admin_web` interface can access these pages. `/system-admin` remains the login page.
- [x] Production deployment files: isolated Docker Compose stack, Caddy HTTPS routing, secret placeholders, off-site backup copier, deployment guide, and published-port validation (frontend still needs its documented build-argument change).
- [x] SMTP transport authentication, implicit TLS and production-default STARTTLS enforcement, secret-safe failure messages, authenticated production checks, and Mailpit-compatible local defaults; focused tests pass, full E2E verification is pending a dedicated `TEST_DATABASE_URL`.
- [x] Hospital-admin invitations frontend: protected route, current-hospital cursor list, send/resend/revoke actions and conflict handling; the existing Users invite button opens the connected form (FR-INV-09; BR-15).
- [x] Hospital-admin audit frontend: protected, Bangkok-dated cursor list and CSV export; search, category and non-change filtering apply only to loaded rows because the API lacks these filters, and exports explicitly warn that they include non-change events (BR-02/09).
- [x] Hospital-admin settings frontend: protected hospital details, bilingual consent drafts, saved-text preview and immediate publication, version history and outdated-patient list (FR-HAS-01–05); author is unavailable, and the backend permits multiple drafts although the frontend discourages creating another.
- [x] Server-side authorization for hospital-admin users and patients routes using the active session context; the `/hospital-admin` login page remains public.
- [x] Hospital-admin users and patients frontend uses the current-hospital APIs for filtered lists, profile/role management, soft deletion and restoration; patient list lacks deletion markers and age/log/photo counts, and patient creation/detail UI remains unavailable (BR-02/03/04/05/07).
- [x] Shared admin sidebar navigation, account identity and logout across hospital/system admin pages; hospital switching remains unavailable and the existing clinical-app link needs a real route and interface handoff.
- [x] Hospital-admin audit log matches the system-admin page: backend returns hospital-scoped actor, target and patient display names (BR-02/04/09), and the page shows readable Time/User/Action/Target/Details rows with 15-per-page Previous/Next paging, hospital categories and custom date range; all events (including sign-ins and views) are listed, with search and category filtering applied to the loaded page.
- [x] Clinical app hospital choice and switching: multi-hospital logins keep the short-lived ticket per tab and finish on `/choose-hospital` via `/auth/select-hospital` (FR-AUTH-05); signed-in users switch there via `/auth/switch-context` (FR-CTX-06; BR-02/09). Only doctor/staff hospitals are listed.
- [x] Hospital-admin photo export page: select patients, Bangkok date range, area/digit/mode filters and original/edited copy; background ZIP into a separate expiring MinIO export bucket (`h/{hospital}/u/{user}/{id}.zip`, lifecycle rule + hourly sweep), files renamed `{HN}_{date}_{area}-D{digit}_{CLIN|DERM}_{nnn}` under `Naillog_export_{date}/{HN}_{Last}_{First}/{log date_HHmm}/` with manifest.csv, presigned `attachment` download link, per-patient EXPORT audit with photo IDs before delivery, Caddy route for the export bucket, PostgreSQL E2E coverage; in-memory job state is single-instance; no schema changes (BR-02/07/09/16).
- [x] Session lifetime and auto-logout fix: sessions last 24 hours from login, or 3 days with keep-me-logged-in (now on all three logins, including system admin); no idle timeout; refresh cookie uses a fixed `/api/v1/auth` path; the frontend renews the 15-minute access cookie through `/auth/refresh` (one refresh at a time across tabs) and protected server pages try a refresh before sending users to login (FR-SES-01; no schema changes).
- [x] Derived clinical and patient-profile thumbnails and patient-summary PDF images honor EXIF orientation without changing originals; an opt-in, dry-run-capable maintenance command regenerates existing thumbnails from originals while preserving clinical edits (NFR-07; no schema changes).
- [x] Automatic patient HNs no longer carry the Thai-year suffix: new HNs are a six-digit running number per hospital (`000124`); existing `000123-69` HNs are unchanged and still count, so numbering continues without reuse (BR-12; no schema changes).
