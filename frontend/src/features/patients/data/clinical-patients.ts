export type ClinicalPatientTagId =
  | "follow-up-dec"
  | "teaching-case"
  | "on-terbinafine"
  | "research-cohort"
  | "check-culture";

export const CLINICAL_PATIENT_TAG_PRESENTATION: Record<
  ClinicalPatientTagId,
  { label: string; dot: string; badge: string }
> = {
  "follow-up-dec": {
    label: "Follow-up Dec",
    dot: "bg-[#e77528]",
    badge: "bg-[#fde7d5] text-[#98410d]",
  },
  "teaching-case": {
    label: "Teaching case",
    dot: "bg-[#4b86d5]",
    badge: "bg-[#e5efff] text-[#315d98]",
  },
  "on-terbinafine": {
    label: "On terbinafine",
    dot: "bg-[#399653]",
    badge: "bg-[#dff4e3] text-[#28673b]",
  },
  "research-cohort": {
    label: "Research cohort",
    dot: "bg-[#9064c2]",
    badge: "bg-[#efe5ff] text-[#60438d]",
  },
  "check-culture": {
    label: "Check culture",
    dot: "bg-[#d64b4b]",
    badge: "bg-[#fde1e1] text-[#a62d2d]",
  },
};

export type ClinicalPatient = {
  id: string;
  name: string;
  initials: string;
  hospitalNumber: string;
  lastVisit: string;
  tags: ClinicalPatientTagId[];
  photoUrl?: string | null;
  consentStatus?: string;
};

export const CLINICAL_PATIENT_TAG_FILTERS: {
  id: "all" | ClinicalPatientTagId;
  label: string;
}[] = [
  { id: "all", label: "All" },
  ...Object.entries(CLINICAL_PATIENT_TAG_PRESENTATION).map(([id, tag]) => ({
    id: id as ClinicalPatientTagId,
    label: tag.label,
  })),
];

export const CLINICAL_PATIENTS: ClinicalPatient[] = [
  {
    id: "somchai-ruangrit",
    name: "Somchai Ruangrit",
    initials: "SR",
    hospitalNumber: "HN-204871",
    lastVisit: "Sep 3, 2026",
    tags: ["follow-up-dec", "on-terbinafine"],
  },
  {
    id: "nattapong-kittisak",
    name: "Nattapong Kittisak",
    initials: "NK",
    hospitalNumber: "HN-205003",
    lastVisit: "Sep 3, 2026",
    tags: ["teaching-case"],
  },
  {
    id: "suda-panyawong",
    name: "Suda Panyawong",
    initials: "SP",
    hospitalNumber: "HN-204955",
    lastVisit: "Sep 5, 2026",
    tags: ["follow-up-dec", "research-cohort", "on-terbinafine"],
  },
  {
    id: "kanokwan-srisawat",
    name: "Kanokwan Srisawat",
    initials: "KS",
    hospitalNumber: "HN-205110",
    lastVisit: "Sep 8, 2026",
    tags: ["on-terbinafine"],
  },
  {
    id: "pornchai-wattana",
    name: "Pornchai Wattana",
    initials: "PW",
    hospitalNumber: "HN-205122",
    lastVisit: "Sep 8, 2026",
    tags: [],
  },
  {
    id: "ratree-boonmee",
    name: "Ratree Boonmee",
    initials: "RB",
    hospitalNumber: "HN-205187",
    lastVisit: "Sep 12, 2026",
    tags: ["check-culture", "follow-up-dec"],
  },
  {
    id: "malee-thongdee",
    name: "Malee Thongdee",
    initials: "MT",
    hospitalNumber: "HN-205301",
    lastVisit: "Sep 24, 2026",
    tags: ["teaching-case"],
  },
];

export function getClinicalPatient(patientId?: string) {
  if (!patientId) return CLINICAL_PATIENTS[0];
  return CLINICAL_PATIENTS.find((patient) => patient.id === patientId);
}
