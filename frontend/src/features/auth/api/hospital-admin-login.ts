import { apiPost, ApiClientError } from "@/lib/api-client";

export interface HospitalAdminOption {
  id: string;
  name: string;
  address: string;
  roles: ["hospital_admin"];
}

export interface HospitalAdminLoginChoice {
  requiresHospitalChoice: true;
  loginTicket: string;
  hospitals: HospitalAdminOption[];
}

export interface HospitalAdminLoginComplete {
  requiresHospitalChoice: false;
  hospital: { id: string; name: string };
  role: "hospital_admin";
}

export type HospitalAdminLoginResponse =
  | HospitalAdminLoginChoice
  | HospitalAdminLoginComplete;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isHospitalOption(value: unknown): value is HospitalAdminOption {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.address === "string" &&
    Array.isArray(value.roles) &&
    value.roles.length > 0 &&
    value.roles.every((role) => role === "hospital_admin")
  );
}

function isLoginComplete(value: unknown): value is HospitalAdminLoginComplete {
  return (
    isRecord(value) &&
    value.requiresHospitalChoice === false &&
    isRecord(value.hospital) &&
    typeof value.hospital.id === "string" &&
    typeof value.hospital.name === "string" &&
    value.role === "hospital_admin"
  );
}

function isLoginChoice(value: unknown): value is HospitalAdminLoginChoice {
  return (
    isRecord(value) &&
    value.requiresHospitalChoice === true &&
    typeof value.loginTicket === "string" &&
    Array.isArray(value.hospitals) &&
    value.hospitals.length > 1 &&
    value.hospitals.every(isHospitalOption)
  );
}

function invalidResponse(): ApiClientError {
  return new ApiClientError(
    "The server returned an unexpected login response.",
    "server",
    200,
  );
}

export async function hospitalAdminLogin(
  identifier: string,
  password: string,
  keepLoggedIn: boolean,
): Promise<HospitalAdminLoginResponse> {
  const response = await apiPost<unknown>("/auth/hospital-admin/login", {
    identifier,
    password,
    keepLoggedIn,
  });

  if (isLoginComplete(response)) return response;
  if (isLoginChoice(response)) return response;

  throw invalidResponse();
}

export async function selectHospital(
  loginTicket: string,
  hospitalId: string,
): Promise<HospitalAdminLoginComplete> {
  const response = await apiPost<unknown>("/auth/select-hospital", {
    loginTicket,
    hospitalId,
  });

  if (!isLoginComplete(response)) throw invalidResponse();
  return response;
}
