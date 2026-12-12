import type { AuthRole } from "@/features/auth/api/get-me";

/**
 * FR-AUTH-05: a clinical account with several hospitals gets a short-lived
 * login ticket instead of a session. The login page keeps it here (per tab)
 * until /choose-hospital exchanges it with /auth/select-hospital.
 */
export interface ClinicalLoginChoice {
  loginTicket: string;
  hospitals: { id: string; name: string; roles: AuthRole[] }[];
  expiresAt: number;
}

const STORAGE_KEY = "naillog.clinicalLoginChoice";
// The backend ticket lives 300 seconds; stop offering it a little earlier.
const TICKET_LIFETIME_MS = 290_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Returns the choice from an /auth/app/login response, or null when a session was created. */
export function parseLoginChoice(
  response: unknown,
): Omit<ClinicalLoginChoice, "expiresAt"> | null {
  if (
    !isRecord(response) ||
    response.requiresHospitalChoice !== true ||
    typeof response.loginTicket !== "string" ||
    !Array.isArray(response.hospitals)
  ) {
    return null;
  }
  const hospitals = response.hospitals.filter(
    (hospital): hospital is ClinicalLoginChoice["hospitals"][number] =>
      isRecord(hospital) &&
      typeof hospital.id === "string" &&
      typeof hospital.name === "string" &&
      Array.isArray(hospital.roles),
  );
  return hospitals.length > 0 ? { loginTicket: response.loginTicket, hospitals } : null;
}

export function saveLoginChoice(choice: Omit<ClinicalLoginChoice, "expiresAt">) {
  sessionStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ ...choice, expiresAt: Date.now() + TICKET_LIFETIME_MS }),
  );
}

export function readLoginChoice(): ClinicalLoginChoice | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const choice = JSON.parse(raw) as ClinicalLoginChoice;
    if (
      typeof choice.loginTicket !== "string" ||
      !Array.isArray(choice.hospitals) ||
      typeof choice.expiresAt !== "number" ||
      choice.expiresAt <= Date.now()
    ) {
      clearLoginChoice();
      return null;
    }
    return choice;
  } catch {
    clearLoginChoice();
    return null;
  }
}

export function clearLoginChoice() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage unavailable: nothing to clear.
  }
}
