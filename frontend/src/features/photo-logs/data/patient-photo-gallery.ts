import type { PatientPhotoGalleryResponse } from "@/features/photo-logs/api/photo-logs";
import type {
  PhotoLogAreaId,
  PhotoLogMode,
} from "@/features/photo-logs/data/photo-log-creation";

const API_TO_UI_AREA: Record<
  PatientPhotoGalleryResponse["groups"][number]["photos"][number]["area"],
  PhotoLogAreaId
> = {
  left_hand: "left-hand",
  right_hand: "right-hand",
  left_foot: "left-foot",
  right_foot: "right-foot",
};

export interface PatientPhotoGalleryLog {
  id: string;
  dateLabel: string;
  time: string;
}

export interface PatientPhotoGalleryPhoto {
  id: string;
  logId: string;
  areaId: PhotoLogAreaId;
  digit: number;
  mode: PhotoLogMode;
  takenAt: string;
  dateLabel: string;
  time: string;
  originalUrl: string;
  /** The photo as saved by the user (crop and rotation applied). */
  displayUrl: string;
  thumbnailUrl: string | null;
}

function formatDateTime(value: string) {
  const date = new Date(value);
  return {
    dateLabel: new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Bangkok",
    }).format(date),
    time: new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Bangkok",
    }).format(date),
  };
}

export function mapPatientPhotoGallery(response: PatientPhotoGalleryResponse) {
  const logs: PatientPhotoGalleryLog[] = response.groups.map((group) => ({
    id: group.photoLogId,
    ...formatDateTime(group.capturedAt),
  }));
  const logById = new Map(logs.map((log) => [log.id, log]));
  const photos = response.groups.flatMap((group) => {
    const log = logById.get(group.photoLogId);
    if (!log) return [];

    return group.photos.map((photo) => ({
      id: photo.id,
      logId: group.photoLogId,
      areaId: API_TO_UI_AREA[photo.area],
      digit: photo.digit,
      mode: photo.mode,
      takenAt: photo.takenAt,
      dateLabel: log.dateLabel,
      time: log.time,
      originalUrl: photo.originalUrl,
      displayUrl: photo.displayUrl ?? photo.originalUrl,
      thumbnailUrl: photo.thumbnailUrl,
    }));
  });

  return { logs, photos };
}
