import { apiPostMultipart } from "@/lib/api-client";
import type { PhotoLogSessionPhoto } from "@/features/photo-logs/components/PhotoLogSessionProvider";
import type {
  PhotoLogAreaId,
  PhotoLogMode,
} from "@/features/photo-logs/data/photo-log-creation";

type ApiPhotoArea = "left_hand" | "right_hand" | "left_foot" | "right_foot";

const API_AREA: Record<PhotoLogAreaId, ApiPhotoArea> = {
  "left-hand": "left_hand",
  "right-hand": "right_hand",
  "left-foot": "left_foot",
  "right-foot": "right_foot",
};

export interface UploadedPatientPhoto {
  id: string;
  photoLogId: string;
  area: ApiPhotoArea;
  digit: number;
  mode: PhotoLogMode;
  takenAt: string;
  source: "camera" | "gallery";
  capturedBy: string;
  capturedByRole: string;
  deviceType: string | null;
  contentType: string | null;
  fileSizeBytes: string | null;
  originalWidthPixels: number | null;
  originalHeightPixels: number | null;
  rotationDegrees: number;
  originalUrl: string;
  thumbnailUrl: string | null;
  thumbnailAvailable: boolean;
  thumbnailWarning: string | null;
}

export async function uploadPatientPhoto(
  patientId: string,
  photo: PhotoLogSessionPhoto,
  clientSessionId: string,
): Promise<UploadedPatientPhoto> {
  const formData = new FormData();
  formData.append("file", photo.file, photo.fileName);
  formData.append("area", API_AREA[photo.areaId]);
  formData.append("digit", String(photo.digit));
  formData.append("mode", photo.mode);
  formData.append("takenAt", photo.takenAt);
  formData.append("source", photo.origin === "Camera" ? "camera" : "gallery");
  formData.append("clientSessionId", clientSessionId);
  formData.append("idempotencyKey", photo.idempotencyKey);
  formData.append("cropSettings", JSON.stringify(photo.cropSettings));
  formData.append("rotationDegrees", String(photo.cropSettings.rotation));
  formData.append("startNewLog", "false");

  return apiPostMultipart<UploadedPatientPhoto>(
    `/patients/${encodeURIComponent(patientId)}/photos`,
    formData,
  );
}
