# Frontend API guide

This guide describes the current backend. See the [OpenAPI document](openapi.json)
and [backend README](../backend/README.md) for endpoint details. Local API base
URL: `http://localhost:3001/api/v1`; `/health` is unversioned. Swagger UI is
at [http://localhost:3001/api/docs](http://localhost:3001/api/docs) when enabled.

## Login and session

Send `credentials: 'include'` on **every** browser request, including login,
hospital selection, refresh, and the handoff exchange. Access and refresh
tokens are HttpOnly, SameSite=Lax cookies; do not read or store tokens in
JavaScript. Configure the backend CORS origin and use HTTPS in deployment.

| Login endpoint | Identifier |
| --- | --- |
| `POST /auth/system-admin/login` | System-admin email |
| `POST /auth/hospital-admin/login` | Hospital email or national ID/passport |
| `POST /auth/app/login` | Hospital email, national ID/passport, or doctor's medical license |

Send `{ "identifier": "...", "password": "..." }`; hospital-admin and app
login also accept `keepLoggedIn`. A single eligible hospital logs in directly.
If `requiresHospitalChoice` is true, show the returned `hospitals`, then POST
`{ "loginTicket": "...", "hospitalId": "<uuid>" }` to
`/auth/select-hospital`. Both the ticket and its separate HTTP-only browser
binding cookie are required and expire after five minutes. Do not copy the
ticket to a different browser.

Use `GET /auth/me` for the current context. `POST /auth/switch-context` accepts
`hospitalId`, `role`, or both; the backend revalidates the membership and
interface. A system-admin response includes the account email in `user.email`;
other interfaces do not expose that field. A system-admin session cannot switch.
To open hospital administration from an eligible app session, POST
`/auth/app/admin-handoff`, navigate to its
`handoffUrl`, and exchange the single-use code using
`POST /auth/hospital-admin/handoff-exchange`. The code expires after 60 seconds
and is held in server process memory.

The access cookie defaults to 15 minutes. `POST /auth/refresh` rotates the
refresh token and issues cookies; it must also include credentials. A `401`
means the request is not authenticated or its session/context is no longer
valid. After an expired access token, try refresh and retry the request once;
if refresh fails, return to login. Removing the active role invalidates that
session on its next request (401): do not repeatedly retry refresh.
`POST /auth/logout` revokes the session. A session ends 3 days after login when
`keepLoggedIn` is selected, otherwise 24 hours after login; activity and refresh
do not extend it, and there is no inactivity timeout. All three logins (system
admin, hospital admin, clinical app) accept `keepLoggedIn`.

## Errors

HTTP errors have `{ statusCode, message, error, code? }`; validation `message`
may be an array. `code` is optional, so handle the HTTP status when absent.
Some conflicts also include `existingPatientId`, `matchingPatients`, or
`current`. Never disclose another user's identifier when reporting a duplicate.
Suggested behaviors below are UI guidance, not server guarantees.

| Code | HTTP | Suggested screen behavior |
| --- | --- | --- |
| `DUPLICATE_IDENTIFIER` | 409 | Show generic identifier-in-use message. |
| `IDENTIFIER_IN_USE` | 409 | Show generic email-in-use message. |
| `EMAIL_CHANGE_INVALID` | 410 | Explain link is invalid or expired; request a new one. |
| `INVITATION_USED` | 410 | Show invitation already used. |
| `INVITATION_EXPIRED` | 410 | Ask an admin for a new invitation. |
| `INVITATION_REVOKED` | 410 | Show invitation revoked; contact an admin. |
| `WRONG_FLOW` | 409 | Offer the other invitation acceptance flow. |
| `INVALID_INVITATION_SCOPE` | 409 | Correct hospital and invited role. |
| `INVALID_INVITATION_ROLES` | 409 | Correct the offered roles. |
| `ALREADY_MEMBER` | 409 | Use role management instead. |
| `INVITATION_NOT_PENDING` | 409 | Reload invitation status. |
| `ALREADY_HAS_ROLES` | 409 | Explain all offered roles are already held. |
| `CONSENT_REQUIRED` | 403 | Obtain valid consent before capturing photos. |
| `CONSENT_NOT_VALID` | 409 | Reload consent; no valid consent can be withdrawn. |
| `CONSENT_NOT_PUBLISHED` | 409 | Ask the hospital admin to publish a statement. |
| `TAG_NAME_EXISTS` | 409 | Choose another tag name. |
| `POSSIBLE_DUPLICATE` | 409 | Review returned matching patients before confirming. |
| `STALE` | 409 | Reload the current patient and resolve the conflicting edit. |
| `HN_EXISTS` | 409 | Use a different hospital number. |
| `IDEMPOTENCY_KEY_REUSED` | 409 | Do not reuse the key for a different photo. |
| `BACKUP_IN_PROGRESS` | 409 | Wait for the current backup. |
| `ALREADY_ASSIGNED` | 409 | Reload the user's roles. |
| `LAST_SYSTEM_ADMIN` | 409 | Keep at least one active system admin. |
| `LAST_HOSPITAL_ADMIN` | 409 | Keep at least one active hospital admin. |
| `HOSPITAL_NAME_IN_USE` | 409 | Choose a different hospital name. |
| `USER_NOT_ACTIVE` | 409 | Reload the user and check their status. |
| `CANNOT_REMOVE_OWN_ADMIN` | 409 | Ask another authorized admin to manage the role. |
| `ROLE_REMOVAL_CONFIRMATION_REQUIRED` | 409 | Review the consequences and confirm where supported. |
| `CONSENT_TRANSLATIONS_REQUIRED` | 409 | Provide both required translations before publishing. |
| `CONSENT_VERSION_NOT_PUBLISHED` | 409 | Reload the statement's publication status. |
| `CONSENT_VERSION_IMMUTABLE` | 409 | Create or edit a draft instead. |

## Lists, media and uploads

Cursor-paged endpoints generally return `{ items, nextCursor }`; pass the
returned opaque `nextCursor` as `cursor` with the same filters and sort. A null
cursor means no next page. Check each endpoint for its default and maximum
`limit`.

Photo and consent signature responses can contain presigned URLs valid for five
minutes. Treat them as temporary: request the resource again when they expire;
never persist the URL as the photo identity.

Clinical photo upload is `POST /patients/:patientId/photos` using
`multipart/form-data` with exactly one binary `file`. Accepted image bytes are
JPEG, PNG, or HEIC, up to 25 MB; extensions and supplied MIME types are not
trusted. Send `area`, `digit` (1–5), `mode`, ISO `takenAt`, `source` (`camera`
or `gallery`), UUID `clientSessionId`, and UUID `idempotencyKey`. Optional
fields are `deviceType`, `cropSettings`, `rotationDegrees`, and `startNewLog`.
Use the same `clientSessionId` for a capture session. Generate a new
`idempotencyKey` for each photo and reuse that same key when retrying that
photo. The backend groups same-session photos in one log; other sessions can
join the latest log within four hours unless `startNewLog` is true.

## Values, dates and search

* Roles: `system_admin`, `hospital_admin`, `hospital_staff`, `doctor`.
* Areas: `left_hand`, `right_hand`, `left_foot`, `right_foot`.
* Modes: `clinical`, `dermoscope`.
* Tag colors: `orange`, `red`, `yellow`, `green`, `teal`, `blue`, `purple`, `grey`.
* Consent statuses: `pending`, `valid`, `withdrawn`, `superseded`.

Send timestamps as ISO 8601 with an explicit UTC offset (prefer `Z`); the
backend stores timestamps in UTC. Calendar grouping uses the user's configured
time zone, defaulting to `Asia/Bangkok`; use the returned `timeZone` with the
calendar date. Search log-date filters use Bangkok calendar days.

`GET /search` requires `type=patients|logs|notes`. `GET /search/quick` returns
up to five results of each kind; patient-scoped search is
`GET /patients/:id/search`. Filters, including area, mode, author, patient tags,
consent and dates, are described in the [backend search documentation](../backend/README.md).
Scope and permissions are enforced server-side.

## CSV downloads

System and hospital admin audit exports return `text/csv` and use the same
filters and cursor boundary as their list routes. Fetch with credentials, check
the status before downloading, then save the response as a file. The export can
reject an overly broad request; narrow its filters. System-admin exports redact
patient data.

## Development accounts

After running the development seed, the following accounts use the
development-only password `Password123`. Never use these accounts in production.

| Interface | Email | Other identifier |
| --- | --- | --- |
| System admin | `sysadmin@naillog.test` | — |
| Hospital admin | `admin-a@naillog.test` | `SEED-ADMIN-A-ID` |
| App doctor | `doctor-a@naillog.test` | `SEED-DOCTOR-A-ID`, `SEED-LICENSE-A` |
| App staff | `staff-a@naillog.test` | `SEED-STAFF-A-ID` |
| App multi-hospital | `multi-a@naillog.test` or `multi-b@naillog.test` | `SEED-MULTI-ID`, `SEED-MULTI-LICENSE` |

## Generate TypeScript types

From the repository root, generate a declaration file using
`npx openapi-typescript docs/openapi.json -o frontend/src/types/api.d.ts`.
Regenerate after `cd backend && npm run docs:openapi`. Types describe the
documented API; still handle HTTP errors and validate untrusted data.
