import { apiGet } from "@/lib/api-client";

export type PhotoLogApiArea =
  | "left_hand"
  | "right_hand"
  | "left_foot"
  | "right_foot";

export type PhotoLogApiMode = "clinical" | "dermoscope";

export interface PhotoLogListItem {
  id: string;
  capturedAt: string;
  capturedBy: {
    id: string;
    firstName: string;
    lastName: string;
  };
  clinicalPhotoCount: number;
  dermoscopePhotoCount: number;
  areas: PhotoLogApiArea[];
  latestNoteStartedAt: string | null;
}

export interface PhotoLogListResponse {
  items: PhotoLogListItem[];
  nextCursor: string | null;
  totalLogs: number;
  totalPhotos: number;
}

export interface PhotoLogNoteResponse {
  id: string;
  text: string;
  photoId: string | null;
  author: {
    id: string;
    title: string | null;
    firstName: string;
    lastName: string;
  };
  role: string;
  createdAt: string;
  editedBy: {
    id: string;
    title: string | null;
    firstName: string;
    lastName: string;
    role: string;
  } | null;
  editedAt: string | null;
}

export interface PhotoLogDetailResponse {
  id: string;
  patientId: string;
  capturedAt: string;
  capturedBy: {
    id: string;
    firstName: string;
    lastName: string;
  };
  clinicalPhotoCount: number;
  dermoscopePhotoCount: number;
  countsByMode: Record<string, number>;
  countsByArea: Record<string, number>;
  notes: PhotoLogNoteResponse[];
}

export interface PatientPhotoGalleryResponse {
  groups: Array<{
    photoLogId: string;
    capturedAt: string;
    photos: Array<{
      id: string;
      area: PhotoLogApiArea;
      digit: number;
      mode: PhotoLogApiMode;
      takenAt: string;
      capturedBy: {
        id: string;
        firstName: string;
        lastName: string;
      };
      originalUrl: string;
      thumbnailUrl: string | null;
      thumbnailWarning: string | null;
    }>;
  }>;
}

export interface GetPhotoLogsParams {
  limit?: number;
  cursor?: string;
  area?: PhotoLogApiArea;
  mode?: PhotoLogApiMode;
  capturedBy?: string;
}

export async function getPatientPhotoLogs(
  patientId: string,
  params: GetPhotoLogsParams = {},
): Promise<PhotoLogListResponse> {
  const query = new URLSearchParams();
  if (params.limit !== undefined) query.set("limit", String(params.limit));
  if (params.cursor !== undefined) query.set("cursor", params.cursor);
  if (params.area !== undefined) query.set("area", params.area);
  if (params.mode !== undefined) query.set("mode", params.mode);
  if (params.capturedBy !== undefined) {
    query.set("capturedBy", params.capturedBy);
  }

  const queryString = query.toString();
  return apiGet<PhotoLogListResponse>(
    `/patients/${encodeURIComponent(patientId)}/photo-logs${
      queryString ? `?${queryString}` : ""
    }`,
  );
}

export async function getPhotoLog(
  logId: string,
): Promise<PhotoLogDetailResponse> {
  return apiGet<PhotoLogDetailResponse>(
    `/photo-logs/${encodeURIComponent(logId)}`,
  );
}

export async function getPatientPhotoGallery(
  patientId: string,
): Promise<PatientPhotoGalleryResponse> {
  return apiGet<PatientPhotoGalleryResponse>(
    `/patients/${encodeURIComponent(patientId)}/photos`,
  );
}
