import { apiGet, apiPost } from "@/lib/api-client";

export type ExportArea = "left_hand" | "right_hand" | "left_foot" | "right_foot";
export type ExportMode = "clinical" | "dermoscope";
export type ExportVersion = "original" | "edited";

export interface PhotoExportRequest {
  patientIds: string[];
  /** Asia/Bangkok calendar days, YYYY-MM-DD, inclusive. */
  from: string;
  to: string;
  areas?: ExportArea[];
  digits?: number[];
  modes?: ExportMode[];
  version: ExportVersion;
}

export interface PhotoExport {
  id: string;
  status: "pending" | "ready" | "failed";
  fileName: string;
  patientCount: number | null;
  photoCount: number | null;
  createdAt: string | null;
  expiresAt: string | null;
  downloadUrl: string | null;
  downloadUrlExpiresAt: string | null;
}

export function startPhotoExport(input: PhotoExportRequest) {
  return apiPost<PhotoExport>("/hospital-admin/photo-exports", input);
}

export function getPhotoExport(id: string) {
  return apiGet<PhotoExport>(`/hospital-admin/photo-exports/${encodeURIComponent(id)}`, { cache: "no-store" });
}
