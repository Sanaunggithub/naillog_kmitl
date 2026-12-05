export type PhotoLogTagId =
  | "follow-up-dec"
  | "teaching-case"
  | "on-terbinafine";

export type PhotoLogCalendarEntry = {
  id: string;
  date: string;
  patientName: string;
  hospitalNumber: string;
  time: string;
  tags: PhotoLogTagId[];
};

export const PHOTO_LOG_FILTERS: {
  id: "all" | PhotoLogTagId;
  label: string;
}[] = [
  { id: "all", label: "All" },
  { id: "follow-up-dec", label: "Follow-up Dec" },
  { id: "teaching-case", label: "Teaching case" },
  { id: "on-terbinafine", label: "On terbinafine" },
];

export const PHOTO_LOG_CALENDAR_ENTRIES: PhotoLogCalendarEntry[] = [
  {
    id: "log-2026-09-01-1",
    date: "2026-09-01",
    patientName: "Pimchanok Srisawat",
    hospitalNumber: "HN-204612",
    time: "09:15",
    tags: ["follow-up-dec"],
  },
  {
    id: "log-2026-09-03-1",
    date: "2026-09-03",
    patientName: "Somchai Ruangrit",
    hospitalNumber: "HN-204871",
    time: "10:40",
    tags: ["follow-up-dec", "on-terbinafine"],
  },
  {
    id: "log-2026-09-03-2",
    date: "2026-09-03",
    patientName: "Nattapong Kittisak",
    hospitalNumber: "HN-204908",
    time: "09:25",
    tags: ["teaching-case"],
  },
  {
    id: "log-2026-09-05-1",
    date: "2026-09-05",
    patientName: "Suda Charoen",
    hospitalNumber: "HN-205104",
    time: "11:05",
    tags: ["on-terbinafine"],
  },
  {
    id: "log-2026-09-08-1",
    date: "2026-09-08",
    patientName: "Kanda Boonmee",
    hospitalNumber: "HN-205231",
    time: "13:20",
    tags: ["follow-up-dec", "teaching-case"],
  },
  {
    id: "log-2026-09-12-1",
    date: "2026-09-12",
    patientName: "Wichai Sombat",
    hospitalNumber: "HN-205540",
    time: "10:10",
    tags: ["on-terbinafine"],
  },
  {
    id: "log-2026-09-18-1",
    date: "2026-09-18",
    patientName: "Araya Phrom",
    hospitalNumber: "HN-206114",
    time: "14:30",
    tags: ["teaching-case"],
  },
  {
    id: "log-2026-09-24-1",
    date: "2026-09-24",
    patientName: "Niran Wong",
    hospitalNumber: "HN-206731",
    time: "08:55",
    tags: ["follow-up-dec", "on-terbinafine"],
  },
];
