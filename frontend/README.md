# Frontend

## Clinical camera

Patient profile photos and clinical photo capture request the rear camera by
default, with ideal 4096 x 2160 resolution and no audio. Switch camera changes
the preferred facing direction for this browser tab's session. When a device
does not have the requested camera, the browser may use another one. The full,
unmirrored live frame matches the captured image. Hardware zoom controls appear
only when the browser reports a usable zoom range; there is no digital zoom.
Gallery and the phone-camera picker remain available when live camera access is
blocked or unavailable. Live preview requires HTTPS or localhost.

The backend accepts JPEG, PNG and HEIC images up to 25 MiB per photo. Photo-log
gallery and phone-camera selection reject files over that limit; patient profile
photos are checked for size at the consent step. Some phone photos can exceed
the limit, and formats such as WebP are not accepted by the backend.

## Invitation configuration

The public invitation preview does not return the invited email address. New
users may leave the email field blank to use that address, or enter a different
address. Existing users must enter their hospital email and authenticate as the
account that owns the invited address.

New-account acceptance requires approved legal documents and a terms version.
The backend contract does not specify their URLs or version. Before building the
frontend, configure these public build-time environment variables with the
approved values:

- `NEXT_PUBLIC_TERMS_VERSION`: version of the terms being accepted, 1–30 characters.
- `NEXT_PUBLIC_TERMS_URL`: HTTPS or same-origin path to the Terms of Use.
- `NEXT_PUBLIC_PRIVACY_URL`: HTTPS or same-origin path to the Privacy Policy.

New-account submission remains unavailable until all three are configured.
Existing-account acceptance does not require these settings. Rebuild the
frontend after changing them.

For Docker Compose, pass the values as build arguments, for example:

```sh
docker compose build \
  --build-arg NEXT_PUBLIC_TERMS_VERSION="$NEXT_PUBLIC_TERMS_VERSION" \
  --build-arg NEXT_PUBLIC_TERMS_URL="$NEXT_PUBLIC_TERMS_URL" \
  --build-arg NEXT_PUBLIC_PRIVACY_URL="$NEXT_PUBLIC_PRIVACY_URL" frontend
docker compose up -d frontend
```

Set these shell variables to the approved values first. Runtime-only
environment variables do not change a Next.js public value already baked into
an image.

## Hospital-admin users and patients

The Users page manages current-hospital profiles and roles through the
hospital-admin API. Invitations continue to open the existing Invitations
workflow. Other hospitals are represented only by a count on the user detail.

The Patients page lists current-hospital patients, supports search, sorting,
soft deletion and restoration, and uses the patient detail endpoint to show
the current log and photo counts before deletion. The list API does not include
age, log/photo counts, or a deletion-status marker. Consequently those columns
are empty, and when “Show deleted” is selected, active and deleted rows cannot
be distinguished: restore is available for each row and the server rejects
inapplicable requests. The list also excludes patients hidden by the current
user by default. There is no patient creation form or hospital-admin patient
detail screen on this page. Photo URLs are kept only in page memory and hidden
before their five-minute expiry.

## Admin navigation and sessions

The admin sidebars share navigation and a client session provider. The provider
loads the current account once while navigating within an admin interface;
server-side authorization checks remain separate. The logo links to the
interface's login route. Logout attempts to revoke the session, clears
in-memory identity state, and returns to that login route even if the request
fails. If revocation fails, the server session and its HTTP-only cookies may
still be valid; retry logout when connectivity is restored.

The hospital switch control is disabled until an authenticated switcher is
implemented. The existing `/choose-hospital` screen uses mock data. The
role-gated clinical-app link retains its existing `/doctor` target, but that
route has no page and hospital-admin sessions cannot currently enter the
protected clinical interface directly.
