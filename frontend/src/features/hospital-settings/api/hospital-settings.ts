import { apiGet, apiPatch, apiPost } from "@/lib/api-client";

export interface HospitalSettings {
  name: string;
  address: string;
  phone: string;
  consent: { status: "published" | "missing"; version: string | null; effectiveAt: string | null };
  warningNoPublishedConsent: boolean;
}

export interface ConsentVersion {
  id: string;
  version: string;
  status: "draft" | "published" | "superseded";
  effectiveAt: string | null;
  createdAt: string;
  publishedAt: string | null;
  translations: { th?: string; en?: string };
}

export interface ConsentVersionListItem extends ConsentVersion {
  signedPatientCount: number;
}

export interface OutdatedPatient {
  id: string;
  patientHn: string;
  firstName: string;
  lastName: string;
  consentVersion: string;
  consentedAt: string;
}

const BASE = "/hospital-admin/consent/versions";
const versionPath = (id: string) => `${BASE}/${encodeURIComponent(id)}`;

export const getHospital = () => apiGet<HospitalSettings>("/hospital-admin/hospital");
export const listVersions = () => apiGet<ConsentVersionListItem[]>(BASE);
export const getVersion = (id: string) => apiGet<ConsentVersion>(versionPath(id));
export const createVersion = () => apiPost<ConsentVersion>(BASE, {});
export const saveVersion = (id: string, translations: { th: string; en: string }) =>
  apiPatch<ConsentVersion>(versionPath(id), translations);
export const previewVersion = (id: string) => apiGet<ConsentVersion>(`${versionPath(id)}/preview`);
export const publishVersion = (id: string, effectiveAt: string) =>
  apiPost<ConsentVersion>(`${versionPath(id)}/publish`, { effectiveAt });
export const getOutdatedPatients = (id: string) =>
  apiGet<OutdatedPatient[]>(`${versionPath(id)}/outdated-patients`);
