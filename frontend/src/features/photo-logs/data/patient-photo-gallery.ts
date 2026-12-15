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

const UI_TO_API_AREA: Record<
  PhotoLogAreaId,
  PatientPhotoGalleryResponse["groups"][number]["photos"][number]["area"]
> = {
  "left-hand": "left_hand",
  "right-hand": "right_hand",
  "left-foot": "left_foot",
  "right-foot": "right_foot",
};

export interface PatientPhotoGalleryLog {
  id: string;
  capturedAt: string;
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
  logCapturedAt: string;
  logDateLabel: string;
  logTime: string;
  dateLabel: string;
  time: string;
  capturedByName: string;
  originalUrl: string;
  /** The photo as saved by the user (crop and rotation applied). */
  displayUrl: string;
  thumbnailUrl: string | null;
}

export function formatPhotoDateTime(value: string, timeZone: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return { dateLabel: "Date unavailable", time: "Time unavailable" };
  }

  return {
    dateLabel: new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone,
    }).format(date),
    time: new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone,
    }).format(date),
  };
}

export function toPhotoLogApiArea(areaId: PhotoLogAreaId) {
  return UI_TO_API_AREA[areaId];
}

export function mapPatientPhotoGallery(response: PatientPhotoGalleryResponse) {
  const timeZone = response.timeZone || "Asia/Bangkok";
  const logs: PatientPhotoGalleryLog[] = response.groups.map((group) => ({
    id: group.photoLogId,
    capturedAt: group.capturedAt,
    ...formatPhotoDateTime(group.capturedAt, timeZone),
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
      logCapturedAt: log.capturedAt,
      logDateLabel: log.dateLabel,
      logTime: log.time,
      ...formatPhotoDateTime(photo.takenAt, timeZone),
      capturedByName:
        [photo.capturedBy?.firstName, photo.capturedBy?.lastName]
          .filter((name) => typeof name === "string" && name.trim())
          .join(" ") || "Unknown user",
      originalUrl: photo.originalUrl,
      displayUrl: photo.displayUrl ?? photo.originalUrl,
      thumbnailUrl: photo.thumbnailUrl,
    }));
  });

  return { logs, photos };
}
