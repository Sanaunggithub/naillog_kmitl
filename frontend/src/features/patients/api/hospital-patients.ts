import { apiDelete, apiGet, apiPost } from "@/lib/api-client";

export interface HospitalPatient {
  id: string;
  name: string;
  patientHn: string;
  lastVisit: string | null;
  consentStatus: "valid" | "pending" | "withdrawn" | "superseded";
  hidden: boolean;
  photoUrl: string | null;
  tags: { id: string; name: string; color: string | null }[];
}
export type PatientSort = "lastVisit" | "name" | "createdAt";
export function listHospitalPatients(filters: { search?: string; sort: PatientSort; cursor?: string; limit?: number; includeDeleted?: boolean }) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value !== undefined && value !== "" && value !== false) params.set(key, String(value));
  return apiGet<{ items: HospitalPatient[]; nextCursor: string | null }>(`/patients?${params}`);
}
export function getPatientCounts(id: string) {
  return apiGet<{ logCount: number; photoCount: number }>(`/patients/${encodeURIComponent(id)}`);
}
export function deletePatient(id: string, reason: string) {
  return apiDelete<{ success: boolean }>(`/patients/${encodeURIComponent(id)}`, reason.trim() ? { reason: reason.trim() } : {});
}
export function restorePatient(id: string) {
  return apiPost(`/patients/${encodeURIComponent(id)}/restore`, {});
}
