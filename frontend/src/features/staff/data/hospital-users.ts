export type HospitalUserRole = "Doctor" | "Hospital staff" | "Hospital admin";

export type HospitalUser = {
  initials: string;
  name: string;
  email: string;
  affiliation: string;
  roles: HospitalUserRole[];
  status: "Active";
  lastLogin: string;
};

export const HOSPITAL_USERS: HospitalUser[] = [
  {
    initials: "PS",
    name: "Dr. Peerada Sermswan (you)",
    email: "peerada.s@bangkokskin.co.th",
    affiliation: "Also at 1 other hospital",
    roles: ["Doctor", "Hospital admin"],
    status: "Active",
    lastLogin: "Today, 18:40",
  },
  {
    initials: "SP",
    name: "Somsak Prasert",
    email: "somsak.p@bangkokskin.co.th",
    affiliation: "Only at this hospital",
    roles: ["Hospital admin"],
    status: "Active",
    lastLogin: "Yesterday",
  },
  {
    initials: "AR",
    name: "Dr. Anan Rattanakul",
    email: "anan.r@bangkokskin.co.th",
    affiliation: "Only at this hospital",
    roles: ["Doctor"],
    status: "Active",
    lastLogin: "25 Oct 2026",
  },
  {
    initials: "WC",
    name: "Wanida Chaiyasit",
    email: "wanida.c@bangkokskin.co.th",
    affiliation: "Only at this hospital",
    roles: ["Hospital staff"],
    status: "Active",
    lastLogin: "Today, 09:12",
  },
  {
    initials: "KW",
    name: "Dr. Kittipong Wongsa",
    email: "kittipong.w@bangkokskin.co.th",
    affiliation: "Also at 1 other hospital",
    roles: ["Doctor"],
    status: "Active",
    lastLogin: "20 Oct 2026",
  },
  {
    initials: "NT",
    name: "Narumon Thepsiri",
    email: "narumon.t@gmail.com",
    affiliation: "Only at this hospital",
    roles: ["Hospital staff", "Doctor"],
    status: "Active",
    lastLogin: "18 Oct 2026",
  },
];
