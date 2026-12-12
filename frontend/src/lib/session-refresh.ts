// FR-SES-01: the access cookie lasts 15 minutes; the session itself lasts
// 24 hours (or 3 days with "Keep me logged in"). When the access cookie has
// run out, POST /auth/refresh issues a new one until the session expires.

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"
).replace(/\/+$/, "");

const LOCK_NAME = "naillog-session-refresh";
const LAST_REFRESH_KEY = "naillog:last-session-refresh";
// A refresh by another tab this recent already put a new access cookie in the
// shared cookie jar, so this tab can retry without rotating the token again.
const RECENT_REFRESH_MS = 30_000;

// Public endpoints answer 401 for business reasons (wrong password, bad code).
// Retrying them after a refresh would, for example, count a failed login twice.
const NO_REFRESH_PATH =
  /^\/(auth\/(refresh|select-hospital|forgot-password|reset-password|hospital-admin\/handoff-exchange|[a-z-]+\/login)|invitations\/|me\/email-change\/confirm)/;

let refreshInFlight: Promise<boolean> | null = null;

export function shouldRefreshFor(path: string): boolean {
  return !NO_REFRESH_PATH.test(path);
}

function readLastRefresh(): number {
  try {
    return Number(window.localStorage.getItem(LAST_REFRESH_KEY)) || 0;
  } catch {
    return 0;
  }
}

function writeLastRefresh(): void {
  try {
    window.localStorage.setItem(LAST_REFRESH_KEY, String(Date.now()));
  } catch {
    // Storage can be unavailable (private mode); the refresh still worked.
  }
}

async function callRefresh(): Promise<boolean> {
  if (Date.now() - readLastRefresh() < RECENT_REFRESH_MS) return true;
  try {
    const response = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
      method: "POST",
      credentials: "include",
    });
    if (response.ok) writeLastRefresh();
    return response.ok;
  } catch {
    return false;
  }
}

async function refreshAcrossTabs(): Promise<boolean> {
  // The backend revokes the session when an old refresh token is reused, so
  // two tabs must never refresh with the same token at the same time.
  if (typeof navigator !== "undefined" && navigator.locks?.request) {
    return navigator.locks.request(LOCK_NAME, callRefresh);
  }
  return callRefresh();
}

/** Gets a new access cookie. Resolves false when the session has ended. */
export function refreshSession(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  refreshInFlight ??= refreshAcrossTabs().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}
