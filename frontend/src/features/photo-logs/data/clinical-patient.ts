import type { PatientDetail } from "@/features/patients/api/patients";
import type { ClinicalPatient } from "@/features/patients/data/clinical-patients";

export function toClinicalPatient(detail: PatientDetail): ClinicalPatient {
  const firstNameInitial = Array.from(detail.firstName.trim())[0] ?? "";
  const lastNameInitial = Array.from(detail.lastName.trim())[0] ?? "";

  return {
    id: detail.id,
    name: [detail.firstName, detail.lastName].filter(Boolean).join(" "),
    initials: `${firstNameInitial}${lastNameInitial}`.toLocaleUpperCase() || "?",
    hospitalNumber: detail.patientHn,
    lastVisit: detail.lastVisit ?? "",
    tags: [],
    photoUrl: detail.photoUrl,
    consentStatus: detail.consentStatus,
  };
}
