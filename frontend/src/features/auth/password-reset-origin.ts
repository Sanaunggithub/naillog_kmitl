/**
 * The three login pages share one forgot/reset flow. The origin decides the
 * wording and where the user returns after resetting their password. The reset
 * email link carries only the token, so the origin chosen on the forgot-password
 * page is remembered in this browser.
 */
export type PasswordResetOrigin = "login" | "hospital-admin" | "system-admin";

interface PasswordResetOriginConfig {
  eyebrow: string;
  loginPath: string;
  identifierLabel: string;
  identifierPlaceholder: string;
}

export const PASSWORD_RESET_ORIGINS: Record<
  PasswordResetOrigin,
  PasswordResetOriginConfig
> = {
  login: {
    eyebrow: "Naillog app",
    loginPath: "/login",
    identifierLabel: "Email, national ID / passport, or license no.",
    identifierPlaceholder: "name@hospital.org",
  },
  "hospital-admin": {
    eyebrow: "Hospital admin",
    loginPath: "/hospital-admin",
    identifierLabel: "Email or national ID / passport",
    identifierPlaceholder: "name@hospital.org",
  },
  "system-admin": {
    eyebrow: "System admin",
    loginPath: "/system-admin",
    identifierLabel: "Email address",
    identifierPlaceholder: "name@naillog.app",
  },
};

const STORAGE_KEY = "naillog.passwordResetOrigin";

export function parsePasswordResetOrigin(value: unknown): PasswordResetOrigin {
  return typeof value === "string" && value in PASSWORD_RESET_ORIGINS
    ? (value as PasswordResetOrigin)
    : "login";
}

export function rememberPasswordResetOrigin(origin: PasswordResetOrigin): void {
  try {
    localStorage.setItem(STORAGE_KEY, origin);
  } catch {
    // Storage can be unavailable (private mode); the app login is the fallback.
  }
}

export function readPasswordResetOrigin(): PasswordResetOrigin {
  try {
    return parsePasswordResetOrigin(localStorage.getItem(STORAGE_KEY));
  } catch {
    return "login";
  }
}

/** Mirrors the backend rule: at least 8 characters with letters and numbers. */
export function isAcceptablePassword(password: string): boolean {
  return password.length >= 8 && /\p{L}/u.test(password) && /\p{N}/u.test(password);
}

export const PASSWORD_RULE_MESSAGE =
  "Password must be at least 8 characters and contain letters and numbers";
