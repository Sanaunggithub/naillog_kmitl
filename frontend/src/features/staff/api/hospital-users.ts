import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/api-client";

export type HospitalRole = "hospital_admin" | "hospital_staff" | "doctor";
export type UserStatus = "active" | "disabled";
export interface HospitalUser {
  id: string;
  firstName: string;
  lastName: string;
  title: string | null;
  email: string;
  roles: HospitalRole[];
  status: UserStatus;
  lastLoginAt: string | null;
  cursorId: string;
}
export interface HospitalUserDetail extends Omit<HospitalUser, "email" | "cursorId"> {
  gender: string | null;
  phoneNumber: string | null;
  identityDocumentType: string | null;
  emailAtThisHospital: string;
  otherHospitalMembershipCount: number;
}
export interface UserUpdate {
  firstName?: string;
  lastName?: string;
  title?: string | null;
  gender?: string | null;
  phoneNumber?: string | null;
  emailAtThisHospital?: string;
  identityDocumentType?: string | null;
  identityDocumentNumber?: string | null;
  medicalLicenseNumber?: string | null;
}
export function listHospitalUsers(filters: { search?: string; role?: HospitalRole; status?: UserStatus; cursor?: string; limit?: number }) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value !== undefined && value !== "") params.set(key, String(value));
  const query = params.toString();
  return apiGet<{ items: HospitalUser[]; nextCursor: string | null }>(`/hospital-admin/users${query ? `?${query}` : ""}`);
}
export function getHospitalUser(id: string) {
  return apiGet<HospitalUserDetail>(`/hospital-admin/users/${encodeURIComponent(id)}`);
}
export function updateHospitalUser(id: string, input: UserUpdate) {
  return apiPatch<HospitalUserDetail>(`/hospital-admin/users/${encodeURIComponent(id)}`, input);
}
export function addHospitalRole(id: string, role: HospitalRole) {
  return apiPost(`/hospital-admin/users/${encodeURIComponent(id)}/roles`, { role });
}
export function removeHospitalRole(id: string, role: HospitalRole, confirm: boolean) {
  return apiDelete(`/hospital-admin/users/${encodeURIComponent(id)}/roles/${encodeURIComponent(role)}`, confirm ? { confirm: true } : {});
}
