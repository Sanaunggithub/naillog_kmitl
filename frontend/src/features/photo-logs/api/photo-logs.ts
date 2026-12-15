import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/api-client";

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
  timeZone?: string;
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
      /** Saved crop/rotation applied; the original when unedited. */
      displayUrl?: string;
      thumbnailUrl: string | null;
      thumbnailWarning: string | null;
    }>;
  }>;
}

export interface CalendarDateCount {
  date: string;
  logCount: number;
}

export interface CalendarMonthResponse {
  month: string;
  timeZone: string;
  dates: CalendarDateCount[];
}

export interface CalendarDayLog {
  id: string;
  capturedAt: string;
  patient: {
    id: string;
    name: string;
    patientHn: string;
  };
  capturedBy: {
    id: string;
    name: string;
    role: string;
  };
  photoCount: number;
}

export interface CalendarDayResponse {
  date: string;
  timeZone: string;
  items: CalendarDayLog[];
}

interface CalendarFilters {
  scope?: "mine" | "all";
  tagIds?: string[];
  showHidden?: boolean;
}

export interface GetCalendarMonthParams extends CalendarFilters {
  month: string;
}

export interface GetCalendarDayParams extends CalendarFilters {
  date: string;
}

export interface GetPhotoLogsParams {
  limit?: number;
  cursor?: string;
  area?: PhotoLogApiArea;
  mode?: PhotoLogApiMode;
  capturedBy?: string;
}

export interface GetPatientPhotoGalleryParams {
  area?: PhotoLogApiArea;
  digit?: number;
  mode?: PhotoLogApiMode;
}

function buildCalendarQuery(
  dateParameter: "month" | "date",
  dateValue: string,
  params: CalendarFilters,
): string {
  const query = new URLSearchParams([[dateParameter, dateValue]]);
  if (params.scope !== undefined) query.set("scope", params.scope);
  params.tagIds?.forEach((tagId) => query.append("tagIds", tagId));
  if (params.showHidden !== undefined) {
    query.set("showHidden", String(params.showHidden));
  }
  return query.toString();
}

export async function getCalendarMonth(
  params: GetCalendarMonthParams,
): Promise<CalendarMonthResponse> {
  const query = buildCalendarQuery("month", params.month, params);
  return apiGet<CalendarMonthResponse>(`/calendar?${query}`);
}

export async function getCalendarDay(
  params: GetCalendarDayParams,
): Promise<CalendarDayResponse> {
  const query = buildCalendarQuery("date", params.date, params);
  return apiGet<CalendarDayResponse>(`/calendar/day?${query}`);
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

/** Saves a note on a photo log; the server records author, role and audit (BR-09). */
export async function createPhotoLogNote(
  logId: string,
  text: string,
): Promise<{ id: string }> {
  return apiPost<{ id: string }>(
    `/photo-logs/${encodeURIComponent(logId)}/notes`,
    { text },
  );
}

/** Edits a note; the server keeps the previous text in version history (FR-NOTE-06; BR-09). */
export async function updatePhotoLogNote(
  noteId: string,
  text: string,
): Promise<{ id: string; text: string; updatedAt: string }> {
  return apiPatch(`/notes/${encodeURIComponent(noteId)}`, { text });
}

/** Soft-deletes a note; a hospital admin can restore it (BR-07; BR-09). */
export async function deletePhotoLogNote(
  noteId: string,
  reason?: string,
): Promise<{ success: true }> {
  return apiDelete(
    `/notes/${encodeURIComponent(noteId)}`,
    reason ? { reason } : {},
  );
}

export async function getPatientPhotoGallery(
  patientId: string,
  params: GetPatientPhotoGalleryParams = {},
): Promise<PatientPhotoGalleryResponse> {
  const query = new URLSearchParams();
  if (params.area !== undefined) query.set("area", params.area);
  if (params.digit !== undefined) query.set("digit", String(params.digit));
  if (params.mode !== undefined) query.set("mode", params.mode);
  const queryString = query.toString();

  return apiGet<PatientPhotoGalleryResponse>(
    `/patients/${encodeURIComponent(patientId)}/photos${
      queryString ? `?${queryString}` : ""
    }`,
  );
}
