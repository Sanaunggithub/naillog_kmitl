import {
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  apiPostMultipart,
  apiPut,
} from "@/lib/api-client";

export type PatientTagColor =
  | "orange"
  | "red"
  | "yellow"
  | "green"
  | "teal"
  | "blue"
  | "purple"
  | "grey";

export interface PatientTag {
  id: string;
  tagName: string;
  color: PatientTagColor;
  createdAt: string;
  updatedAt: string;
}

export interface PatientListTag {
  id: string;
  name: string;
  color: PatientTagColor;
}

export interface PatientListItem {
  id: string;
  name: string;
  patientHn: string;
  lastVisit: string | null;
  consentStatus: string;
  hidden: boolean;
  photoUrl: string | null;
  tags: PatientListTag[];
}

export interface PatientDetail {
  id: string;
  patientHn: string;
  firstName: string;
  lastName: string;
  gender: string | null;
  dateOfBirth: string | null;
  nationality: string | null;
  mobilePhone: string | null;
  email: string | null;
  createdAt: string;
  updatedAt: string;
  consentStatus: string;
  _count: { photoLogs: number };
  diagnosisLabel: string | null;
  lastVisit: string | null;
  logCount: number;
  photoCount: number;
  hidden: boolean;
  tags: PatientListTag[];
  photoUrl: string | null;
}

export interface PatientDiagnosisHistoryItem {
  id: string;
  label: string;
  createdBy: { name: string; title: string | null };
  role: string;
  createdAt: string;
  endedAt: string | null;
  editedBy: { name: string; title: string | null; role: string } | null;
  editedAt: string | null;
  version: number;
}

export interface PatientDiagnosisVersion {
  version: number;
  label: string;
  author: { name: string; title: string | null };
  role: string;
  createdAt: string;
}

export interface PatientDiagnosisEditResponse {
  id?: string;
  label?: string;
  version?: number;
  changed: boolean;
}

export interface PatientDiagnosisCurrent {
  id: string;
  label: string;
  version: number;
}

export interface PatientUpdateInput {
  expectedUpdatedAt: string;
  patientHn?: string;
  firstName?: string;
  lastName?: string;
  gender?: "male" | "female" | "other" | null;
  dateOfBirth?: string | null;
  nationality?: string | null;
  mobilePhone?: string | null;
  email?: string | null;
}

export interface PatientConsentInput {
  language: "th" | "en";
  signatureImage: string;
  signerName: string;
  signerRole: "patient" | "legal_representative";
  relationship?: string;
}

export interface CreatePatientInput {
  /** Leave out to have the server assign the next HN, e.g. 000123-69. */
  patientHn?: string;
  firstName: string;
  lastName: string;
  gender?: "male" | "female" | "other";
  dateOfBirth?: string;
  nationality?: string;
  mobilePhone?: string;
  email?: string;
  consent: PatientConsentInput;
  confirmDuplicate?: boolean;
}

export type CreatePatientResponse = Pick<
  PatientDetail,
  | "id"
  | "patientHn"
  | "firstName"
  | "lastName"
  | "gender"
  | "dateOfBirth"
  | "nationality"
  | "mobilePhone"
  | "email"
  | "createdAt"
  | "updatedAt"
  | "consentStatus"
>;

export type PatientUpdateResponse = Pick<
  PatientDetail,
  | "id"
  | "patientHn"
  | "firstName"
  | "lastName"
  | "gender"
  | "dateOfBirth"
  | "nationality"
  | "mobilePhone"
  | "email"
  | "updatedAt"
  | "consentStatus"
>;

export interface PatientPhotoUploadResponse {
  id: string;
  uploadedAt: string;
  isCurrent: boolean;
  contentType: string | null;
  fileSizeBytes: string | null;
  widthPixels: number | null;
  heightPixels: number | null;
  thumbnailUrl: string | null;
}

export interface PatientListResponse {
  items: PatientListItem[];
  nextCursor: string | null;
}

export interface GetPatientsParams {
  search?: string;
  sort?: "lastVisit" | "name" | "createdAt";
  cursor?: string;
  limit?: number;
  includeDeleted?: boolean;
  tagIds?: string[];
  addedByMe?: boolean;
  showHidden?: boolean;
}

export async function getPatients(
  params: GetPatientsParams = {},
): Promise<PatientListResponse> {
  const query = new URLSearchParams();

  if (params.search !== undefined) query.set("search", params.search);
  if (params.sort !== undefined) query.set("sort", params.sort);
  if (params.cursor !== undefined) query.set("cursor", params.cursor);
  if (params.limit !== undefined) query.set("limit", String(params.limit));
  if (params.includeDeleted !== undefined) {
    query.set("includeDeleted", String(params.includeDeleted));
  }
  params.tagIds?.forEach((tagId) => query.append("tagIds", tagId));
  if (params.addedByMe !== undefined) {
    query.set("addedByMe", String(params.addedByMe));
  }
  if (params.showHidden !== undefined) {
    query.set("showHidden", String(params.showHidden));
  }

  const queryString = query.toString();
  return apiGet<PatientListResponse>(
    `/patients${queryString ? `?${queryString}` : ""}`,
  );
}

/** Preview of the HN the next new patient gets when none is typed (e.g. 000123-69). */
export async function getNextPatientHn(): Promise<string> {
  return (await apiGet<{ patientHn: string }>("/patients/next-hn", { cache: "no-store" }))
    .patientHn;
}

export async function getPatientTags(): Promise<PatientTag[]> {
  return apiGet<PatientTag[]>("/tags");
}

export const PATIENT_TAG_COLORS: PatientTagColor[] = [
  "orange",
  "red",
  "yellow",
  "green",
  "teal",
  "blue",
  "purple",
  "grey",
];

/** Personal tags belong to the current user in the current hospital (BR-06). */
export async function createPatientTag(input: {
  name: string;
  color: PatientTagColor;
}): Promise<PatientTag> {
  return apiPost<PatientTag>("/tags", input);
}

export async function updatePatientTag(
  id: string,
  input: { name?: string; color?: PatientTagColor },
): Promise<PatientTag> {
  return apiPatch<PatientTag>(`/tags/${encodeURIComponent(id)}`, input);
}

/** Sets exactly which of the current user's tags are on a patient. */
export async function replacePatientTags(
  patientId: string,
  tagIds: string[],
): Promise<{ tags: PatientListTag[] }> {
  return apiPut<{ tags: PatientListTag[] }>(
    `/patients/${encodeURIComponent(patientId)}/tags`,
    { tagIds },
  );
}

/** Deleting a tag also removes it from every patient it was on. */
export async function deletePatientTag(id: string): Promise<{ success: true }> {
  return apiDelete<{ success: true }>(`/tags/${encodeURIComponent(id)}`);
}

export async function getPatient(id: string): Promise<PatientDetail> {
  return apiGet<PatientDetail>(`/patients/${encodeURIComponent(id)}`);
}

export async function getPatientDiagnosisHistory(
  patientId: string,
): Promise<PatientDiagnosisHistoryItem[]> {
  return apiGet<PatientDiagnosisHistoryItem[]>(
    `/patients/${encodeURIComponent(patientId)}/diagnosis/history`,
  );
}

export async function setPatientDiagnosis(
  patientId: string,
  label: string,
): Promise<{ label: string; changed: boolean }> {
  return apiPut<{ label: string; changed: boolean }>(
    `/patients/${encodeURIComponent(patientId)}/diagnosis`,
    { label },
  );
}

export async function editPatientDiagnosis(
  patientId: string,
  recordId: string,
  input: { label: string; expectedVersion: number },
): Promise<PatientDiagnosisEditResponse> {
  return apiPatch<PatientDiagnosisEditResponse>(
    `/patients/${encodeURIComponent(patientId)}/diagnoses/${encodeURIComponent(recordId)}`,
    input,
  );
}

export async function getPatientDiagnosisVersions(
  patientId: string,
  recordId: string,
): Promise<PatientDiagnosisVersion[]> {
  return apiGet<PatientDiagnosisVersion[]>(
    `/patients/${encodeURIComponent(patientId)}/diagnoses/${encodeURIComponent(recordId)}/versions`,
  );
}

export async function getDiagnosisSuggestions(
  limit: number,
): Promise<string[]> {
  const query = new URLSearchParams({ limit: String(limit) });
  return apiGet<string[]>(`/diagnosis-suggestions?${query.toString()}`);
}

export async function createPatient(
  input: CreatePatientInput,
): Promise<CreatePatientResponse> {
  return apiPost<CreatePatientResponse>("/patients", input);
}

export async function updatePatient(
  id: string,
  input: PatientUpdateInput,
): Promise<PatientUpdateResponse> {
  return apiPatch<PatientUpdateResponse>(
    `/patients/${encodeURIComponent(id)}`,
    input,
  );
}

export async function uploadPatientPhoto(
  id: string,
  file: File,
): Promise<PatientPhotoUploadResponse> {
  const body = new FormData();
  body.set("file", file);
  return apiPostMultipart<PatientPhotoUploadResponse>(
    `/patients/${encodeURIComponent(id)}/photo`,
    body,
  );
}
