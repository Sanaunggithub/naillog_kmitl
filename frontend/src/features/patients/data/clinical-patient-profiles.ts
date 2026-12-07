export type ClinicalPatientProfile = {
  gender: string;
  dateOfBirth: string;
  nationality: string;
  mobilePhone: string;
  emailAddress: string;
  diagnosis: string;
  ageLabel?: string;
};

const PATIENT_PROFILES: Record<string, ClinicalPatientProfile> = {
  "somchai-ruangrit": {
    gender: "Male",
    dateOfBirth: "12 Apr 1968",
    nationality: "Thai",
    mobilePhone: "+66 89 112 4477",
    emailAddress: "somchai.ruangrit@example.test",
    diagnosis: "Onychomycosis, toenails",
    ageLabel: "58 y",
  },
};

const EMPTY_PROFILE: ClinicalPatientProfile = {
  gender: "—",
  dateOfBirth: "—",
  nationality: "—",
  mobilePhone: "—",
  emailAddress: "—",
  diagnosis: "No diagnosis recorded",
};

export function getClinicalPatientProfile(patientId: string) {
  return PATIENT_PROFILES[patientId] ?? EMPTY_PROFILE;
}
