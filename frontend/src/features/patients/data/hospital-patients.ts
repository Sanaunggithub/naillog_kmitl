export type HospitalPatient = {
  hn: string;
  name: string;
  age: number;
  lastVisit: string;
  logs: number;
  photos: number;
  status: "Active" | "Deleted";
};

export const HOSPITAL_PATIENTS: HospitalPatient[] = [
  {
    hn: "HN-204871",
    name: "Somchai Ruangrit",
    age: 58,
    lastVisit: "3 Sep 2026",
    logs: 6,
    photos: 24,
    status: "Active",
  },
  {
    hn: "HN-205003",
    name: "Nattapong Kittisak",
    age: 41,
    lastVisit: "3 Sep 2026",
    logs: 9,
    photos: 41,
    status: "Active",
  },
  {
    hn: "HN-204955",
    name: "Suda Panyawong",
    age: 66,
    lastVisit: "5 Sep 2026",
    logs: 3,
    photos: 11,
    status: "Active",
  },
  {
    hn: "HN-205110",
    name: "Kanokwan Srisawat",
    age: 35,
    lastVisit: "8 Sep 2026",
    logs: 5,
    photos: 19,
    status: "Active",
  },
  {
    hn: "HN-205122",
    name: "Pornchai Wattana",
    age: 49,
    lastVisit: "8 Sep 2026",
    logs: 4,
    photos: 16,
    status: "Active",
  },
  {
    hn: "HN-205187",
    name: "Ratree Boonmee",
    age: 72,
    lastVisit: "12 Sep 2026",
    logs: 2,
    photos: 8,
    status: "Active",
  },
  {
    hn: "HN-205301",
    name: "Malee Thongdee",
    age: 54,
    lastVisit: "24 Sep 2026",
    logs: 7,
    photos: 29,
    status: "Active",
  },
  {
    hn: "HN-203912",
    name: "Prasert Chaiyaporn",
    age: 63,
    lastVisit: "18 Aug 2026",
    logs: 4,
    photos: 15,
    status: "Deleted",
  },
  {
    hn: "HN-203844",
    name: "Pimchanok Srisuk",
    age: 29,
    lastVisit: "12 Aug 2026",
    logs: 2,
    photos: 7,
    status: "Deleted",
  },
  {
    hn: "HN-203701",
    name: "Chaiwat Meesri",
    age: 57,
    lastVisit: "4 Aug 2026",
    logs: 11,
    photos: 38,
    status: "Deleted",
  },
  {
    hn: "HN-203655",
    name: "Wanna Kerddee",
    age: 44,
    lastVisit: "29 Jul 2026",
    logs: 1,
    photos: 4,
    status: "Deleted",
  },
];
