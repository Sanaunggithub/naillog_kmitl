export type ClinicalPatientTagId =
  | "follow-up-dec"
  | "teaching-case"
  | "on-terbinafine"
  | "research-cohort"
  | "check-culture";

export type ClinicalPatient = {
  id: string;
  name: string;
  initials: string;
  hospitalNumber: string;
  lastVisit: string;
  tags: ClinicalPatientTagId[];
};

export const CLINICAL_PATIENT_TAG_FILTERS: {
  id: "all" | ClinicalPatientTagId;
  label: string;
}[] = [
  { id: "all", label: "All" },
  { id: "follow-up-dec", label: "Follow-up Dec" },
  { id: "teaching-case", label: "Teaching case" },
  { id: "on-terbinafine", label: "On terbinafine" },
  { id: "research-cohort", label: "Research cohort" },
  { id: "check-culture", label: "Check culture" },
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
