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
`MINIO_ENDPOINT`, `MINIO_PUBLIC_ENDPOINT`, `MINIO_ACCESS_KEY`,
`MINIO_SECRET_KEY`, and `MINIO_BUCKET`. `MINIO_PUBLIC_ENDPOINT` defaults to
`http://localhost:9000` for development and must be reachable by browsers that
load returned photo and signature URLs.
Set `MINIO_REGION` if the bucket uses a non-default region; it defaults to
`us-east-1` so presigned URLs can be generated without per-photo region lookup
requests.

## Production configuration and first administrator

When `NODE_ENV=production`, startup validates the complete configuration and
reports all failed rules in one error without printing secret values. Configure
`COOKIE_SECURE=true`; use secrets of at least 32 characters for
`JWT_SECRET`, `NATIONAL_ID_HASH_KEY`, and any `*_ENCRYPTION_KEY`; and replace
the default database and MinIO credentials. `FRONTEND_URL`, `ADMIN_WEB_URL`,
and `MINIO_PUBLIC_ENDPOINT` must use HTTPS and must not point to localhost.
Production mail must use SMTP with a real `SMTP_HOST`, not Mailpit or localhost.
Set `SMTP_USER` and `SMTP_PASSWORD` for authenticated relays. For a trusted
internal relay only, unauthenticated SMTP can be allowed with
`ALLOW_UNAUTHENTICATED_SMTP=true`; otherwise production requires both
credentials. `SMTP_SECURE=true` enables implicit TLS (typically port 465);
otherwise `SMTP_REQUIRE_TLS=true` requires STARTTLS and defaults to true in
production. Never put SMTP credentials in logs or commit them.
Swagger remains disabled unless both `SWAGGER_ENABLED=true` and
`ALLOW_SWAGGER_IN_PRODUCTION=true` are set. Startup warns if backups are
disabled and that backups are not encrypted; restrict backup storage and copy
backups to protected off-host storage.

`TRUST_PROXY` defaults to `false`. Set it to the number of trusted reverse
proxies in front of the API (for example, `1` for one proxy); do not enable
proxy trust unless the network path is controlled. Express then uses the
forwarded client address for audit IPs and secure-cookie behavior. Helmet's
default security headers are enabled, and `X-Powered-By` is disabled.

See the [production deployment guide](../docs/deployment.md) for the Docker
Compose production stack, HTTPS proxy, and operational procedures.

The development seed is refused in production. To create the initial system
administrator, run `npm run bootstrap:admin` once against the production
database, before any active system administrator exists. Set
`BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_FIRST_NAME`, and
`BOOTSTRAP_ADMIN_LAST_NAME`; `BOOTSTRAP_ADMIN_PHONE` is optional. Set
`BOOTSTRAP_ADMIN_PASSWORD` through a deployment secret, or omit it when
running in a terminal to enter the password twice through a hidden prompt.
The password must contain at least eight characters, letters, and numbers.
The command creates the user, email, grant, and audit event atomically, refuses
to run after an active system administrator exists, and prints only the email
and `/system-admin` login address. Remove bootstrap environment secrets after
the command completes.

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
`access_logs` table. VIEW, PRINT, and EXPORT access events are stored as
append-only `audit_logs` rows and exposed through the hospital-scoped access
log endpoint.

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
| POST | `/api/v1/auth/forgot-password` | Request a generic-response password reset email |
| POST | `/api/v1/auth/reset-password` | Consume a one-time password reset token |
| POST | `/api/v1/auth/app/admin-handoff` | Issue a short-lived hospital-admin web handoff from the app |
| POST | `/api/v1/auth/hospital-admin/handoff-exchange` | Exchange a handoff code for a hospital-admin web session |
| POST | `/api/v1/auth/refresh` | Rotate the refresh token |
| POST | `/api/v1/auth/logout` | Revoke the current session |
| GET | `/api/v1/auth/me` | Return the authenticated user's safe profile |
| POST | `/api/v1/auth/switch-context` | Switch to an active hospital and role held by the current user |
| POST | `/api/v1/auth/change-password` | Change password and revoke sessions |

Access and refresh tokens are sent only as `HttpOnly`, `SameSite=Lax` cookies.
The access cookie expires with the configured `JWT_ACCESS_TTL` (15 minutes by
default). The refresh cookie is scoped to `/api/v1/auth`, so `/auth/refresh` and
`/auth/logout` receive it whichever login created it. A session ends at a fixed
time after login, whatever the activity: 3 days with `keepLoggedIn=true`,
otherwise 24 hours. Refreshing never extends it, and in both cases the refresh
cookie survives a browser restart until the session ends. Set `COOKIE_SECURE`
to `true` when serving the application over HTTPS. Browser clients must send
credentials and use the explicit `FRONTEND_URL` CORS origin.
During hospital selection, a separate five-minute, HTTP-only binding cookie
ties the signed login ticket to the browser and interface.

`POST /api/v1/auth/switch-context` accepts an optional `hospitalId`, `role`, or
both. Hospital and role access are re-checked against active memberships and
the current session interface. Supplying only a hospital chooses the starting
role (doctor first for the app); supplying only a role keeps the current
hospital. System-admin sessions cannot switch context. The session row and its
`SWITCHED_HOSPITAL` or `SWITCHED_ROLE` audit entry are updated in one
transaction, and the access token remains unchanged. The next request reads
the new context from the session.

All three login endpoints share a five-failure lockout per resolved account
(or per identifier hash when no account resolves). Failures are counted over
15 minutes after the latest successful login. While locked, attempts—including
correct passwords—return the ordinary generic login error and are not added to
`login_attempts`; the lock expires 15 minutes after its fifth failure. Starting
a lock writes a `LOGIN_FAILED` audit entry. For a resolved account, a plain-text
notice is sent to its active email addresses with the lock time and IP address.

Password-reset requests always return the same `200` response. Only active
accounts receive email; email identifiers address only that exact active email,
while identity-document and doctor-license identifiers notify all active
addresses. Reset tokens are random 256-bit values, stored by SHA-256 hash,
expire after 30 minutes, and are limited to five requests per account and IP
per hour. Request audits contain only the keyed identifier hash. Applying a
reset consumes the token, changes the password, invalidates the account's other
reset tokens, revokes its active sessions, and clears prior lockout failures
within one database transaction.

An app session can request an admin handoff only when the user has an active
hospital-admin role at the current active hospital (FR-CTX-05). Its random
256-bit code is single-use, bound to the source session and hospital, and
expires after 60 seconds. `ADMIN_WEB_URL` selects the destination and defaults
to `http://localhost:3000/admin`. Handoff codes are held in process memory, so
this exchange requires a single backend instance; they are not shared across
replicas or preserved across restarts.

## My account

Authenticated account routes are globally versioned under `/api/v1/me`.
Identity-document and medical-license values are masked in account responses.
The account endpoint exposes only global profile fields and the user's active
hospital memberships; title and medical license updates are restricted to
doctor contexts. Roles, status, and hospital email values cannot be changed
through the account endpoint (FR-SET-03/06). Profile changes check active
identity/license uniqueness with a generic duplicate-identifier response and
write redacted transactional audit diffs (BR-09).

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/v1/me/account` | Get the masked account profile and active hospital memberships |
| PATCH | `/api/v1/me/account` | Update allowed own global profile fields |
| GET | `/api/v1/me/preferences?hospitalId=<uuid>` | Get preferences for an active hospital membership |
| PUT | `/api/v1/me/preferences?hospitalId=<uuid>` | Update preferences for an active hospital membership |
| POST | `/api/v1/me/hospitals/:hospitalId/email-change` | Request a confirmed change to a hospital email |
| POST | `/api/v1/me/email-change/confirm` | Public confirmation endpoint for a 24-hour, single-use email-change link |
| GET | `/api/v1/me/upload-activity` | Get the current user's uploaded-photo counts and latest upload for the current Bangkok-local date |

Upload activity is scoped to the current user and current hospital and excludes
soft-deleted photos. The local date and its UTC query interval use
`Asia/Bangkok`, including the day boundary at 17:00 UTC. Counts by upload
status reflect only values present in the database. Photos waiting to upload
and failed uploads are tracked by the app's offline queue on the device; a
failed upload never reaches the server and therefore cannot appear in this
endpoint.

Preferences support `en` or `th`, imaging mode `clinical` or `dermoscope`,
gallery sort `newest_first` or `oldest_first`, and JSON notification settings.
Email-change confirmation tokens are random 256-bit values; only their SHA-256
hash is stored. A confirmation replaces the selected hospital membership's
email and is audited inside the same transaction (FR-PI-07/08).

## Notifications

Authenticated users on any interface can read and manage their own notifications
under `/api/v1/me/notifications` (FR-NOT-01/02/03, FR-PI-09). Results are newest
first; `limit` defaults to 20 and is capped at 100. `unread` accepts `true` or
`false`, and `cursor` is the notification ID returned as `nextCursor`.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/v1/me/notifications?unread=&cursor=&limit=` | List the current user's in-app notifications |
| GET | `/api/v1/me/notifications/unread-count` | Count unread in-app notifications |
| POST | `/api/v1/me/notifications/:id/read` | Mark one owned notification as read |
| POST | `/api/v1/me/notifications/read-all` | Mark all visible unread notifications as read |

Notification email/in-app preferences use this shape in
`user_hospital_preferences.notification_settings`; omitted values default to
enabled:

```json
{
  "role_added": { "inApp": true, "email": false },
  "role_removed": { "inApp": true, "email": true },
  "profile_changed": { "inApp": true, "email": true },
  "account_disabled": { "inApp": true, "email": true },
  "account_enabled": { "inApp": true, "email": true },
  "note_edited": { "inApp": true, "email": true },
  "note_deleted": { "inApp": true, "email": true }
}
```

For hospital-scoped events, the matching user's preference for that hospital is
used. For global account-status events, a channel is enabled if at least one of
the user's hospital preferences leaves that channel enabled; with no preference
rows, channels default to enabled. Role-removal and account-disabled notices
always remain visible in-app regardless of the in-app setting. An in-app-disabled
event can still be recorded for successful email-delivery tracking, but is
excluded from the inbox and unread count.

The in-app row is inserted in the same transaction as the triggering change.
Email is sent after commit using `EmailService`; delivery failures are logged
without recipient or message data and do not alter the API response. The
`emailed_at` timestamp is set only after a successful send. Notification content
is allow-listed: profile notifications contain changed field names only, and
note notifications contain only the actor's name and that a note was edited or
deleted—never note text or patient/clinical details.

The current `user_notifications.type` database column is unrestricted
`VARCHAR(40)`; the Prisma schema and initial migration define no enum or CHECK
constraint for that field. Application-generated values are `role_added`,
`role_removed`, `profile_changed`, `account_disabled`, `account_enabled`,
`note_edited`, and `note_deleted`.

## Personal tags and hidden patients

Authenticated doctor, hospital staff, and hospital admin routes support personal
tags and hidden-patient flags (BR-06). Tag and assignment rows use the composite
membership/patient foreign keys in `user_tags`, `user_tag_assignments`, and
`user_hidden_patients`; they are isolated by both `user_id` and `hospital_id`.
Personal tag and hide operations do not create audit entries.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/v1/tags` | Create an own tag for the current hospital |
| GET | `/api/v1/tags` | List the user's own tags for the current hospital |
| PATCH | `/api/v1/tags/:id` | Rename or recolor an own tag |
| DELETE | `/api/v1/tags/:id` | Delete an own tag and its assignments |
| PUT | `/api/v1/patients/:id/tags` | Replace an own tag assignment set |
| POST | `/api/v1/patients/:id/hide` | Hide a patient for the current user and hospital |
| POST | `/api/v1/patients/:id/unhide` | Unhide a patient for the current user and hospital |

`GET /api/v1/patients` excludes hidden rows by default. `showHidden=true`
includes them and marks each row with `hidden`; `tagIds` uses any-of filtering
over the user's own tags, and `addedByMe=true` restricts rows to the current
user. Patient list/detail responses include only the user's own tags.
Cross-hospital and cross-user ids return 404 or contain no personal state.

## Calendar and patient history

Clinical roles can query the current hospital's photo-log calendar and a
patient's audit history. Both routes use the active session context for the
hospital; system administrators are denied. Calendar dates are grouped using
the requesting user's stored time zone (default `Asia/Bangkok`). Deleted logs,
deleted patients, and personally hidden patients are excluded unless
`showHidden=true`; `scope=mine` restricts logs to the current user. `tagIds`
accepts a comma-separated list of the current user's tags.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/v1/calendar?month=YYYY-MM&scope=mine\|all&tagIds=<uuid,...>&showHidden=true` | Return active-log counts grouped by local date |
| GET | `/api/v1/calendar/day?date=YYYY-MM-DD&scope=mine\|all&tagIds=<uuid,...>&showHidden=true` | Return that local day's logs, patient and capturing-user names, HN, and active photo counts |
| GET | `/api/v1/patients/:id/history?cursor=<id>&limit=20` | Return newest-first, cursor-paginated patient changes, consent events, photo/log changes, and note events (FR-HIST) |

Patient history is filtered by both current hospital and patient, excludes
views and authentication/session events, and returns redacted change values.
Photo storage keys are never included in calendar or history responses.
E2E fixtures disable their dedicated users and soft-delete history patients
after the test; immutable note-version rows and their parent records are kept
to respect the append-only version history.

## Invitations

Invitation management is available to system administrators in
`system_admin_web` and hospital administrators in `hospital_admin_web`. Role
and interface checks are both enforced. Hospital administrator requests always
use the current hospital from the authenticated context; a caller-supplied
hospital ID is rejected.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/v1/system-admin/invitations` | Invite a system admin without a hospital, or a hospital admin to an active hospital |
| GET | `/api/v1/system-admin/invitations` | List invitations across all hospitals |
| POST | `/api/v1/system-admin/invitations/:id/resend` | Replace a pending invitation token |
| POST | `/api/v1/system-admin/invitations/:id/revoke` | Revoke a pending invitation |
| POST | `/api/v1/hospital-admin/invitations` | Invite hospital admins, staff, and doctors to the current hospital |
| GET | `/api/v1/hospital-admin/invitations` | List invitations for the current hospital |
| POST | `/api/v1/hospital-admin/invitations/:id/resend` | Replace a pending invitation token in the current hospital |
| POST | `/api/v1/hospital-admin/invitations/:id/revoke` | Revoke a pending invitation in the current hospital |

Invitation lists accept `cursor` and `limit` (1–100), return roles, sender,
creation/expiry/acceptance/revocation dates, and report `expired` from the
expiry timestamp. Only one unexpired pending invitation exists per email and
hospital: a replacement revokes the previous invitation. A resend generates a
new random 256-bit token, invalidating the old link. Only the SHA-256 token
hash is stored. Links point to
`FRONTEND_URL/accept-invitation?token=...` and expire after seven days.

If an active account already has every offered role at the target hospital,
creation returns `409 ALREADY_HAS_ROLES` (FR-INV-09); an existing member who
lacks one or more requested roles receives `409 ALREADY_MEMBER` and must be
updated through role management. Invitation creation, resend, replacement
revocation, and explicit revocation write their audit entry inside the same
database transaction as the invitation change (BR-09).

Email configuration uses `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
`SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_REQUIRE_TLS`, `MAIL_FROM`, and
`MAIL_TRANSPORT=smtp|console`. SMTP authentication is enabled only when
`SMTP_USER` is set, and then `SMTP_PASSWORD` is required. `SMTP_SECURE=true`
selects implicit TLS (usually port 465); otherwise `SMTP_REQUIRE_TLS=true`
requires STARTTLS. STARTTLS defaults to true in production and false elsewhere.
Compose connects the backend to Mailpit at `mailpit:1025`; its web inbox is at
`http://localhost:8025`. Leave both credentials empty and keep TLS disabled for
local Mailpit. Production requires credentials unless
`ALLOW_UNAUTHENTICATED_SMTP=true` is explicitly set for a trusted internal
relay. Console transport is allowed only with `NODE_ENV=development`; it writes
the acceptance link to the server log for local development. SMTP credentials
and transport configuration are never logged, and SMTP passwords are redacted
from delivery error messages.

Invitation emails include the original sender, hospital (when applicable),
readable roles, optional personal message, acceptance button and plain link,
and expiry in Asia/Bangkok time. Both text and HTML alternatives are sent; HTML
escapes user-supplied values and preserves message line breaks (BR-15/16).
SMTP delivery errors never include the invitation link or token. Console
transport is development-only and deliberately logs the link, which contains
the token; treat development logs as sensitive.

Invitation links are handled by public, globally versioned routes:

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/v1/invitations/preview?token=...` | Preview sender, hospital, roles, expiry, and whether to use the new- or existing-account flow |
| POST | `/api/v1/invitations/accept-new` | Create an account and accept the invitation |
| POST | `/api/v1/invitations/accept-existing` | Verify an existing account and add the invited hospital access |

Unknown tokens return 404. Expired, revoked, and used links return 410 with
`INVITATION_EXPIRED`, `INVITATION_REVOKED`, and `INVITATION_USED`. Both accept
routes re-check whether the account is new or existing and return `409
WRONG_FLOW` when the UI selected the wrong route (FR-INV-06). New-account
acceptance validates role-specific profile data, password strength, and active
email/identity/license uniqueness; identity documents are stored as an HMAC
lookup hash and authenticated ciphertext. Terms version and acceptance time,
account/access records, invitation state, and `INVITATION_ACCEPTED` audit entry
are committed in one transaction. Existing-account acceptance requires valid
credentials and ownership of the invited email as an active address. Neither
flow logs the user in automatically: success returns `{ accepted: true,
loginInterface }` for the frontend to route to the appropriate login page.

## System administrator management

System-administration routes require both the `system_admin` role and the
`system_admin_web` interface. Hospital administrators and clinical users
receive 403 responses. Routes are globally versioned under `/api/v1`.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/v1/system-admin/hospitals` | Create a hospital |
| GET | `/api/v1/system-admin/hospitals` | Search and page hospitals with administrator, doctor, staff, patient, and published-consent counts |
| GET | `/api/v1/system-admin/hospitals/:id` | Get a hospital and counts |
| PATCH | `/api/v1/system-admin/hospitals/:id` | Update hospital details |
| DELETE | `/api/v1/system-admin/hospitals/:id` | Soft-delete a hospital and return user/patient counts |
| POST | `/api/v1/system-admin/hospitals/:id/restore` | Restore a hospital; conflicts if its active name is already in use |
| GET | `/api/v1/system-admin/users` | Search users by name, email, identity-document hash, or license |
| GET | `/api/v1/system-admin/users/:id` | Get a user's safe profile, roles, and hospital memberships |
| POST/DELETE | `/api/v1/system-admin/users/:id/system-admin` | Grant or revoke system-admin access |
| POST/DELETE | `/api/v1/system-admin/users/:id/hospitals/:hospitalId/hospital-admin` | Grant or revoke hospital-admin access |
| POST | `/api/v1/system-admin/users/:id/disable` | Disable a user, revoke their sessions, and release active identifiers |
| POST | `/api/v1/system-admin/users/:id/enable` | Re-enable a user if their identifiers remain available |
| GET | `/api/v1/system-admin/audit-logs` | Filter and cursor-page audit entries |
| GET | `/api/v1/system-admin/audit-logs/export` | Stream matching audit entries as CSV |

Hospital and user lists accept `search`, `status`, `cursor`, and `limit` where
applicable. Audit filters include `from`, `to`, `hospitalId`, `userId`, `role`,
`action`, `cursor`, and `limit`. Hospital names are unique case-insensitively
among active hospitals. Identity-document lookup compares the configured
HMAC hash; identity-document and license values are never included in user
responses. Disabling a user also protects the last active system admin and
last hospital admin for every active hospital. Removing the last hospital role
revokes the membership. Role/state changes and their audit records are written
in the same database transaction. Patient-related audit results expose record
identifiers but omit change content and patient names; hospital summaries use
aggregate counts only and do not read patient, photo, or consent records.

## OpenAPI documentation

The Swagger UI is available at `/api/docs`, with JSON at `/api/docs-json`,
when `NODE_ENV` is not `production` or both
`SWAGGER_ENABLED=true` and `ALLOW_SWAGGER_IN_PRODUCTION=true`. Keep it disabled
in production unless there is an explicit operational need.
Treat the documentation as sensitive because it describes privileged APIs.
The authentication scheme uses the `naillog_access_token` cookie.
Frontend developers can use the [API guide](../docs/api-guide.md) and the
[local Swagger UI](http://localhost:3001/api/docs).

Run `npm run docs:openapi` from `backend/` to build the application and export
the document to [`docs/openapi.json`](../docs/openapi.json), without listening
or initializing application lifecycle hooks. The normal required environment
variables, including `DATABASE_URL`, must be configured. The export currently
documents patient records, consent, photo logs, gallery, notes and patient
history, including five-minute presigned URL lifetimes. It also covers public
invitations, system and hospital administration, backups, audit CSV exports,
and health. Run `npm run docs:check` to compare registered routes with the
generated document and check for summaries, success schemas, and access
descriptions. This is a completeness check, not a proof that every field or
error is documented correctly.

## System backups

Backup endpoints require both the `system_admin` role and the
`system_admin_web` interface. `POST /api/v1/system-admin/backups` returns HTTP
202 with a queued run ID; `GET /api/v1/system-admin/backups?cursor=&limit=`
lists run history, and `GET /api/v1/system-admin/backups/:id` includes artifact
metadata. There is intentionally no backup download or restore endpoint
(FR-SAB-05). A full run includes the database and photo storage, recorded using
the schema's `database` and `photo_storage` artifact components.

`GET /api/v1/system-admin/backups/retention` returns daily and monthly
`keepCount` and `enabled` values. If no policy exists, they default to 30 and
12, respectively, and are enabled. `PUT` to the same URL accepts
`{"daily": 30, "monthly": 12}`; both values must be integers from 1 to 3650.
It enables both policies and writes old and new values to the audit log
(FR-SAB-04, BR-09). The first successful scheduled run completed in each
Asia/Bangkok calendar month is monthly; other completed runs are daily.
After a successful run, retention removes older files beyond each enabled
limit, preserving the newest completed run. History remains `completed` and
`expiresAt` records removal; failed and running runs are not pruned.

The schedule defaults to `0 2 * * *` in `Asia/Bangkok`. `BACKUP_ENABLED`
defaults to true in production and false in development and tests; set it
explicitly to `true` or `false` to override. `BACKUP_DIR` defaults to
`/backups`, which is mounted from the Compose named volume `backups`.
`BACKUP_CRON` changes the five-field cron expression. The runtime image
includes `pg_dump` 16 to match the PostgreSQL 16 server. E2E tests use a fake
runner; setting `BACKUP_E2E=true` opts into the real runner test against the
dedicated test database and a temporary directory.
The retention E2E suite refuses to run if the dedicated test database already
contains backup runs or retention policies. Set `BACKUP_VERIFY_E2E=true` to
also exercise the real backup runner, checksum failures, and temporary
database restore against a dedicated test bucket and database; this requires
`pg_dump`, `pg_restore`, and database creation privileges.

Database dumps use custom-format `pg_dump`; object files are streamed from the
internal MinIO endpoint into a key-preserving `objects/` directory, with a
manifest containing SHA-256 checksums for the dump and each object. The
photo-storage artifact checksum protects the manifest itself. Run and artifact records expose only relative storage
locations. A photo-storage copy on the same host is not protection against
losing that host; copy completed backups to independent off-host storage as an
operational step. Failed runs never publish a completed run directory, and a
partial run is recorded as `partially_failed` while retaining any successful
component under an `.incomplete/` location.

Scheduled failures, including partially failed runs, trigger a best-effort
plain-text email to each active system administrator's system-admin address.
Delivery results are recorded in `backup_notifications` (FR-SAB-03).
On-demand failures are shown in history and do not send email. Backup files
contain unencrypted patient data; restrict access to backup storage.

For a completed, unexpired run, set `DATABASE_URL` to the database containing
its history and `BACKUP_DIR` to the backup volume, then run
`npm run backup:verify -- <runId>`. It verifies artifact and per-object
checksums, restores the dump into a new temporary `naillog_restore_check_*`
database, prints patient, photo, and audit-log table counts, and drops that
database even if verification fails after creation. This requires `pg_restore`
and permission to create and drop databases. Pre-existing manifests without
object SHA-256 checksums cannot pass. See the [hosting restore runbook](../docs/backup-restore.md)
for offline verification, recovery, and limitations (FR-SAB-05).

## Hospital administrator management

These routes require both the `hospital_admin` role and the
`hospital_admin_web` interface. Every request is scoped to the current
`hospitalId` in the authenticated context; caller-supplied hospital IDs are
not accepted. Doctors and hospital staff receive 403 responses, while users
and consent versions outside the current hospital return 404.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/v1/hospital-admin/users` | Search and cursor-page current-hospital members and their roles |
| GET | `/api/v1/hospital-admin/users/:id` | Get a member's profile and current-hospital email; other memberships are reported as a count |
| PATCH | `/api/v1/hospital-admin/users/:id` | Update global profile fields and only the email used at this hospital |
| POST | `/api/v1/hospital-admin/users/:id/roles` | Add a hospital role |
| DELETE | `/api/v1/hospital-admin/users/:id/roles/:role` | Remove a hospital role; removing the final role requires `{ "confirm": true }` |
| GET | `/api/v1/hospital-admin/consent/versions` | List this hospital's consent versions and signed-patient counts |
| POST | `/api/v1/hospital-admin/consent/versions` | Create a draft, copying translations from the latest published version |
| GET | `/api/v1/hospital-admin/consent/versions/:id` | Read a consent version |
| PATCH | `/api/v1/hospital-admin/consent/versions/:id` | Update Thai/English draft translations |
| GET | `/api/v1/hospital-admin/consent/versions/:id/preview` | Preview the translations as patients see them |
| POST | `/api/v1/hospital-admin/consent/versions/:id/publish` | Publish a complete draft and supersede the previous published version |
| GET | `/api/v1/hospital-admin/consent/versions/:id/outdated-patients` | List patients whose latest valid consent refers to an older version |
| GET | `/api/v1/hospital-admin/hospital` | Read hospital details and the published-consent warning |
| GET | `/api/v1/hospital-admin/audit-logs` | Filter and cursor-page audit entries for this hospital only |
| GET | `/api/v1/hospital-admin/audit-logs/export` | Stream matching audit entries for this hospital as CSV |
| GET | `/api/v1/hospital-admin/access-log` | Filter and cursor-page this hospital's VIEW, PRINT, and EXPORT events (default 20, max 100) |

Profile updates enforce the sign-up formats and active-user uniqueness rules
for email, identity documents, and medical licenses. Duplicate conflicts use a
generic message and never reveal the account holding a value. Identity
documents are HMAC-hashed and encrypted; identity and license values are not
returned. Hospital admins cannot view or modify email addresses at other
hospitals (BR-04). The last hospital admin cannot be removed, and an admin
cannot remove their own administrator role (FR-HAU-05).

Consent translations can only be changed on drafts. Both Thai and English
translations must be non-empty before publication; published content is
immutable, and publishing a new version supersedes the current version. Patient
creation remains blocked until the hospital has a published statement (BR-17).

Both audit CSV export routes use the list endpoint's filters and cursor boundary;
the hospital-admin route is always scoped to the current hospital, while the
system-admin route can filter across the platform or by hospital. Exports stream
UTF-8 CSV with a BOM and RFC 4180 quoting, use a UTC date in the attachment
filename, and write an `EXPORT` audit entry containing the filters and row count.
System-admin patient-record rows include identifiers but omit patient names and
change content. The export cap defaults to 50,000 rows and can be changed with a
positive safe-integer `AUDIT_EXPORT_MAX_ROWS`; larger matches return HTTP 413
with a request to narrow the filters. The list's page-size `limit` does not
truncate an export.
User, role, consent, and other administrative changes write their audit entry
through `AuditService` in the same transaction (BR-09). The implementation
uses the existing Prisma schema without schema changes.
The access log accepts `from`, `to`, `userId`, `patientId`, `action`, `cursor`,
and `limit` filters and returns the actor name/role, patient name/HN, action,
time, and IP address. This endpoint is restricted to hospital-admin web
sessions; doctor and staff sessions receive 403.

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
| GET | `/api/v1/patients/recent` | List up to five most recently viewed patients visible to the current user |
| PATCH | `/api/v1/patients/:id` | Update patient fields using `expectedUpdatedAt` |
| DELETE | `/api/v1/patients/:id` | Soft-delete a patient (hospital admin only) |
| POST | `/api/v1/patients/:id/restore` | Restore a patient (hospital admin only) |
| POST | `/api/v1/patients/:id/photo` | Upload or replace the patient profile photo (`multipart/form-data`, one `file` field; JPEG, PNG, or HEIC up to 25 MB) |
| GET | `/api/v1/patients/:id/photo/history` | List non-deleted profile photos, newest first, with uploader and thumbnail URL |
| DELETE | `/api/v1/patients/:id/photo` | Soft-delete the current profile photo |
| PUT | `/api/v1/patients/:id/diagnosis` | Set the current diagnosis label (`{ "label": "..." }`, 1–100 trimmed characters) |
| DELETE | `/api/v1/patients/:id/diagnosis` | End the current diagnosis label |
| GET | `/api/v1/patients/:id/diagnosis/history` | List diagnosis labels with creator, role, and times |
| GET | `/api/v1/patients/:id/consent` | Get the consent snapshot and a five-minute signature URL |
| GET | `/api/v1/patients/:id/consent/document` | Get the signed consent document, patient/hospital and signer/obtainer details, status, and a five-minute signature URL; records one VIEW audit event |
| POST | `/api/v1/patients/:id/consent` | Record a signed consent |
| POST | `/api/v1/patients/:id/consent/withdraw` | Withdraw consent without deleting existing photos |
| POST | `/api/v1/patients/:id/consent/document/print` | Record a PRINT event for `{ "format": "print" | "pdf" }`; returns 204 |
| POST | `/api/v1/patients/:id/exports` | Record an EXPORT event for `{ "kind": "patient_summary" | "photo_report" | "comparison_sheet" | "consent" | "photos_zip" }`; returns 204 |

Profile-photo uploads sniff the image bytes rather than trusting the supplied
MIME type. Originals and optional 400-pixel thumbnails are stored separately;
the database stores only the original object key. Patient list/detail responses
use a five-minute presigned thumbnail URL as `photoUrl` (or `null`), and profile
photo/history responses never expose storage keys. A replacement keeps the
previous non-deleted photo in history; deleting the current photo does not
promote an older photo. Profile photo and diagnosis mutations are audited in
the same database transaction as their changes (BR-02/07/09).

Patient creation and consent capture write their business and audit rows in one
Prisma transaction. Hospital admins may create patients without consent; those
patients remain pending and cannot pass the photo-capture consent check.
Published consent text is copied into each signed consent record. Signature
images are stored in MinIO; only the object key is stored in PostgreSQL.
The document endpoint returns that stored signed copy rather than the current
statement and never returns the storage key. The legacy consent endpoint keeps
its response shape. Signature image access is provided only through a
five-minute presigned URL. PRINT and EXPORT actions record the actor, active
hospital, patient, item, and request metadata in `audit_logs`.

### Patient PDF reports

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/v1/patients/:id/reports/consent` | Download the exact stored signed consent, signer/obtainer details, signature image, and current consent status as PDF |
| GET | `/api/v1/patients/:id/reports/summary` | Download patient demographics, current diagnosis and consent status, profile photo, and non-deleted photo-log summary as PDF |
| GET | `/api/v1/patients/:id/reports/photos` | Download non-deleted photos grouped by log, with captions and active notes |
| GET | `/api/v1/patients/:id/reports/comparison` | Download a side-by-side sheet for 2–4 photos belonging to the patient |
| GET | `/api/v1/patients/:id/exports/photos.zip` | Stream selected original photos and a CSV manifest in a ZIP |

All report and export routes use the active hospital and user role from
`@CurrentContext`; a system administrator is denied and another hospital's or
soft-deleted patient's ID returns the same 404. `pageSize=a4|letter` and
`lang=th|en` are optional. The default language is the user's saved preference
for that hospital, or English when unset. Thai reports use Buddhist Era dates.
All report timestamps are displayed in Asia/Bangkok.

Photo reports accept comma-separated or repeated `logIds`, `areas`
(`left_hand`, `right_hand`, `left_foot`, `right_foot`), `digits` (1–5), and
`modes` (`clinical`, `dermoscope`) filters. `photosPerPage` accepts 1, 2, 4,
or 6 (default 4). Comparison requires 2–4 distinct `photoIds` from the same
patient. Both endpoints accept the same optional `pageSize` and `lang` values
as the other reports. Photo captions and note timestamps use the report
language and Bangkok time; photo report notes include the author and role.
Stored photo rotations and crop rectangles are applied during rendering;
original objects are never modified. Missing or undecodable images use a
labelled placeholder. A photo selection over `REPORT_MAX_PHOTOS` returns 422
with `REPORT_TOO_LARGE`; a selection with no matching photos returns 422 with
`REPORT_EMPTY`.

The report routes build a complete PDF buffer, write one server-side EXPORT
audit entry, and only then return the attachment. The frontend must not call
the POST consent-document print or patient-export endpoints for these
downloads. Photo report and comparison EXPORT entries include only the report
kind, PDF format, and log/photo/note counts; they never include note text,
patient names, or storage keys. Responses use `Cache-Control: no-store`;
filenames contain only the patient HN and date. Personal patient tags and
hidden-patient state are never included (BR-06). Reports use Sarabun New
regular/bold TTF assets with the included SIPA font license; no browser or
headless rendering is used.

Images are read through the internal MinIO client and resized sequentially
with Sharp. Missing or undecodable images are represented by a labelled
placeholder. Configure resource bounds with:

| Variable | Default | Purpose |
|---|---:|---|
| `REPORT_MAX_BYTES` | `52428800` | Maximum generated PDF size (50 MiB) |
| `REPORT_MAX_CONCURRENCY` | `2` | Simultaneous report generations; excess requests return 503 with `Retry-After` |
| `REPORT_IMAGE_MAX_PX` | `1600` | Maximum width or height for report images |
| `REPORT_MAX_PHOTOS` | `40` | Maximum number of photos in one photo report |
| `REPORT_ZIP_MAX_FILES` | `200` | Maximum number of original files in one ZIP export |
| `REPORT_ZIP_MAX_BYTES` | `1073741824` | Maximum combined original object size in one ZIP export (1 GiB) |
| `MINIO_EXPORT_BUCKET` | `naillog-exports` | Bucket for hospital-admin photo-export ZIPs; must differ from `MINIO_BUCKET` (kept out of backups). In production Caddy forwards `/<bucket>/*` to MinIO |
| `PHOTO_EXPORT_RETENTION_HOURS` | `72` | Photo-export ZIPs are deleted after this (bucket lifecycle rule plus an hourly sweep) |
| `PHOTO_EXPORT_URL_SECONDS` | `300` | Lifetime of a photo-export presigned download link |

Hospital-admin photo exports (`POST /api/v1/hospital-admin/photo-exports`, then
poll `GET /api/v1/hospital-admin/photo-exports/{id}`) use `REPORT_ZIP_MAX_FILES`,
`REPORT_ZIP_MAX_BYTES` and `REPORT_MAX_CONCURRENCY` for their limits. Job status
is kept in memory (single backend instance); a finished ZIP is still found in
storage after a restart.

Photo ZIP exports accept optional comma-separated or repeated `photoIds` and
`logIds`. When both are provided, they select the union of matching photos.
The export rejects selections exceeding either ZIP limit before sending any
bytes. Original objects are streamed through the internal storage client;
archive filenames are ASCII-only and contain no patient name. The manifest
includes the file, position, mode, Bangkok-local capture time, and capturing
user. Each download writes one EXPORT audit entry before streaming starts,
including only log, photo, and active-note counts.

## Photo capture, logs, and gallery

These endpoints use the current hospital from the authenticated context. Only
doctors and hospital staff can upload photos; doctors, hospital staff, and
hospital admins can view logs and galleries. System administrators cannot access
patient records. Capture requires a valid, non-withdrawn patient consent
(BR-10). Photo originals remain untouched, thumbnails are separate JPEGs with
a maximum dimension of 400 pixels, and responses contain five-minute
presigned URLs rather than storage keys. If Sharp cannot decode a HEIC image,
the original is still saved and `thumbnailUrl` is `null`.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/v1/patients/:patientId/photos` | Upload one photo (doctor/staff only) |
| GET | `/api/v1/patients/:patientId/photo-logs` | List newest logs with counts, filters, and cursor pagination |
| GET | `/api/v1/photo-logs/:id` | Get a log and its mode/area counts; records a VIEW audit entry |
| GET | `/api/v1/patients/:patientId/photos` | Get photos grouped by log date with original and thumbnail URLs |
| PATCH | `/api/v1/photos/:id` | Correct photo area, digit, mode, crop settings, or rotation (clinical roles) |
| DELETE | `/api/v1/photos/:id` | Soft-delete a photo (clinical roles; optional `reason`) |
| POST | `/api/v1/photos/:id/restore` | Restore a photo (hospital admin only) |
| PATCH | `/api/v1/photo-logs/:id` | Correct a log's `capturedAt` (clinical roles) |
| DELETE | `/api/v1/photo-logs/:id` | Soft-delete a log and hide its photos and notes (clinical roles; optional `reason`) |
| POST | `/api/v1/photo-logs/:id/restore` | Restore a log and its previously visible contents (hospital admin only) |
| POST | `/api/v1/photo-logs/:id/notes` | Add a note with optional same-log `photoId` (doctor/staff only) |
| PATCH | `/api/v1/notes/:id` | Edit note text (clinical roles); preserves the previous version |
| GET | `/api/v1/notes/:id/versions` | List earlier note versions (clinical roles) |
| DELETE | `/api/v1/notes/:id` | Soft-delete a note (clinical roles; optional `reason`) |
| POST | `/api/v1/notes/:id/restore` | Restore a note (hospital admin only) |
| GET | `/api/v1/patients/:patientId/recently-deleted` | List deleted logs, photos, and notes with deleter and time (hospital admin only) |

The upload uses `multipart/form-data` with exactly one `file` part. Supported
image bytes are JPEG, PNG, and HEIC; file extensions and client MIME headers are
not trusted. Files larger than 25 MB are rejected.

| Field | Required | Values / format |
|---|---|---|
| `area` | Yes | `left_hand`, `right_hand`, `left_foot`, or `right_foot` |
| `digit` | Yes | Integer `1` through `5` |
| `mode` | Yes | `clinical` or `dermoscope` |
| `takenAt` | Yes | ISO 8601 date-time |
| `source` | Yes | `camera` or `gallery` |
| `clientSessionId` | Yes | UUID; photos from the same user and patient session share a log |
| `idempotencyKey` | Yes | UUID; persisted in the existing `photos.client_photo_id` column and unique per user |
| `deviceType` | No | Device label, up to 100 characters |
| `cropSettings` | No | JSON object saved as photo metadata |
| `rotationDegrees` | No | Integer; defaults to `0` |
| `startNewLog` | No | `true` or `false`; defaults to `false` |

Repeated uploads with the same user and `idempotencyKey` return the existing
photo without creating another row or object. Photos with the same client
session join that session's log. For a different session, `startNewLog=true`
forces a new log; otherwise, the upload joins the user's latest patient log
within four hours or starts a new one. The log's captured time is its earliest
photo time.
Photo-log list filters are `area`, `mode`, and `capturedBy`, with optional
`cursor` and a `limit` from 1 to 100. Gallery filters are `area`, `digit`, and
`mode`. Soft-deleted patients, logs, and photos are excluded from normal lists,
log views, and galleries. Deleting a log hides its active photos and notes
without changing their individual deletion state; restoring the log therefore
restores only content that was active before the log was deleted. Note text is
limited to 5,000 characters, and the server sets the author, role, and times.
Editing a note appends its previous text and editor metadata to `note_versions`.
Record changes and views are audited in their database transaction.

## Global search

Clinical users can query `GET /api/v1/search/quick?q=...` to search patients,
photo logs, and notes together, returning up to five matches of each type.
`GET /api/v1/search?q=...&type=patients|logs|notes&limit=20&cursor=...` requires
`type` and returns only that type, with stable cursor pagination. `q` may be
empty when using filters. Matching is hospital-scoped, uses all supplied text
tokens, supports quoted phrases, phone-number normalization, literal `%`/`_`,
and searchable patient DOB, photo area/digit/mode, and local photo-log date
values. Date tokens accept `YYYY-MM-DD`, `DD/MM/YYYY`, or `DD Mon YYYY`;
Buddhist Era years are converted to Gregorian years. Log dates and `from`/`to`
use `Asia/Bangkok` calendar days.

The `/search` filters are:

| Filter | Applies to |
| --- | --- |
| `from`, `to` | `patients` (patients with a matching log), `logs`, `notes` |
| `area`, `digit`, `mode` | `patients` (patients with a matching log), `logs`, `notes` |
| `capturedBy` | `patients` (patients with a log captured by that user), `logs`, `notes` |
| `noteAuthor` | `patients` (patients with a log containing a note by that author), `logs` (logs containing that author's note), `notes` |
| `tagIds`, `addedByMe`, `consentStatus` | `patients`, `logs`, `notes`, applied to the related patient |
| `excludeHidden` | `patients`, `logs`, `notes` |
| `sort=relevance|date|name` | `patients`, `logs`, `notes` |
| `cursor`, `limit` | `patients`, `logs`, `notes` |

Photo filters match one active photo in the log. Tag IDs are checked against
the current user's own tags; consent status is the newest consent for the
patient, or `pending` when there is no consent. Searches do not create audit
entries or expose storage keys.

`GET /api/v1/patients/:id/search?q=...` returns that active patient's matching
logs and notes using the same filters and date rules. Patients outside the
current hospital or soft-deleted patients return 404.

Run the isolated performance harness with `npm run perf:search`. It derives
connection credentials from `DATABASE_URL`, connects only to PostgreSQL's
`postgres` maintenance database and a temporary `naillog_perf` database, and
never connects to the configured development or test database. It refuses to
reuse an existing `naillog_perf`, applies migrations, generates 10,000
patients/logs/photos and 100,000 mixed Thai/English notes without consents,
prints representative timings and `EXPLAIN ANALYZE` plans, fails above 2
seconds per search, and drops only the database created by that run. The
connection user needs database create/drop privileges.

## MinIO

The root `compose.yaml` starts MinIO with a persistent named volume, readiness
health check, and console on port `9001`. Set `MINIO_ROOT_USER`,
`MINIO_ROOT_PASSWORD`, `MINIO_BUCKET`, and optionally `MINIO_HOST_PORT` in the
root `.env` file. The backend container uses `MINIO_ENDPOINT` at
`http://minio:9000` for uploads, bucket checks, and deletes. Presigned GET URLs
use `MINIO_PUBLIC_ENDPOINT` instead (default `http://localhost:9000`), so the
browser can reach MinIO; configure this to the public MinIO address when it is
not running locally. URLs expire after five minutes, and API responses never
expose raw object keys.

### Regenerate existing thumbnails

Back up the database and MinIO first. Stop photo uploads, edits, and other
writers (including other regeneration jobs) for the duration; run a single
instance against the intended database and bucket. Supply `DATABASE_URL`,
`MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY` and `MINIO_BUCKET`
in the environment. The command also runs inside the backend container:

```sh
npm run photos:regenerate-thumbnails -- --dry-run --limit 100
npm run photos:regenerate-thumbnails -- --limit 100
npm run photos:regenerate-thumbnails
```

`--limit` is a positive maximum number of rows examined, not a batch offset;
each invocation starts from the beginning. Omit it to process all rows.
Dry-run reads and renders originals and checks database references but performs
no writes. The command includes soft-deleted photos (for later restoration).
Rows without a thumbnail reference, missing thumbnail objects and missing
originals are skipped and counted separately. It replaces only existing
thumbnail keys, renders clinical crops/rotation from the original,
checks collisions and revalidates each row under a database lock before writing.
It does not update database rows, originals or display copies. Invalid keys,
changed rows, storage errors, undecodable originals and failed renders are
counted as failures, not replaced with unedited photos. Database row locks
cannot prevent direct MinIO writes or all application-side races, hence the
maintenance window. Results are aggregate counts only; any failure yields a
nonzero exit. The operation is safe to rerun after resolving failures; already
processed rows are processed again.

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

The e2e Jest configuration allows up to 15 seconds per test to accommodate
real PostgreSQL and password-hashing work. Re-running the command does not
reset the test database; tests use dedicated accounts and clean up their own
test records.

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
implemented in the `audit` module. Consent, patients, photo logs, media, and
calendar, invitations, and their documented APIs are implemented. Hospitals
and backup modules remain future work.
