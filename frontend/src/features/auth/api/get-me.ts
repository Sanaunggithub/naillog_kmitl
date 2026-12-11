import { ApiClientError, apiGet } from "@/lib/api-client";

export type AuthRole =
  | "doctor"
  | "hospital_staff"
  | "hospital_admin"
  | "system_admin";

export interface AuthMeUser {
  id: string;
  firstName: string;
  lastName: string;
  title: string | null;
}

export interface AuthMeHospital {
  id: string;
  name: string;
}

export interface AuthMeEligibleHospital extends AuthMeHospital {
  roles: AuthRole[];
}

export interface AuthMeResponse {
  user: AuthMeUser;
  interface: "app" | "hospital_admin_web" | "system_admin_web";
  hospital: AuthMeHospital | null;
  role: AuthRole;
  hospitals: AuthMeEligibleHospital[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isAuthRole(value: unknown): value is AuthRole {
  return (
    value === "doctor" ||
    value === "hospital_staff" ||
    value === "hospital_admin" ||
    value === "system_admin"
  );
}

function isHospital(value: unknown): value is AuthMeHospital {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string"
  );
}

function isEligibleHospital(
  value: unknown,
): value is AuthMeEligibleHospital {
  if (!isRecord(value)) return false;
  const roles = value.roles;

  return (
    isHospital(value) &&
    Array.isArray(roles) &&
    roles.every(isAuthRole)
  );
}

function isAuthMeResponse(value: unknown): value is AuthMeResponse {
  return (
    isRecord(value) &&
    isRecord(value.user) &&
    typeof value.user.id === "string" &&
    typeof value.user.firstName === "string" &&
    typeof value.user.lastName === "string" &&
    (typeof value.user.title === "string" || value.user.title === null) &&
    (value.interface === "app" ||
      value.interface === "hospital_admin_web" ||
      value.interface === "system_admin_web") &&
    (value.hospital === null || isHospital(value.hospital)) &&
    isAuthRole(value.role) &&
    Array.isArray(value.hospitals) &&
    value.hospitals.every(isEligibleHospital)
  );
}

export async function getMe(): Promise<AuthMeResponse> {
  const response = await apiGet<unknown>("/auth/me", { cache: "no-store" });

  if (!isAuthMeResponse(response)) {
    throw new ApiClientError(
      "The server returned an unexpected authentication response.",
      "server",
      200,
    );
  }

  return response;
}
