export type SystemUserStatus = "Active" | "Disabled";
export type SystemUserFilter = "All" | "System admins" | "Hospital admins" | "Disabled";

export type SystemUser = {
  initials: string;
  avatarColor: "pink" | "orange" | "blue";
  name: string;
  email: string;
  hospitals: string[];
  systemAdmin: boolean;
  status: SystemUserStatus;
};

export const SYSTEM_USERS: SystemUser[] = [
  {
    initials: "TK",
    avatarColor: "pink",
    name: "Thanawat Klaisi",
    email: "thanawat@naillog.app",
    hospitals: [],
    systemAdmin: true,
    status: "Active",
  },
  {
    initials: "SM",
    avatarColor: "pink",
    name: "Siriporn Mekhala",
    email: "siriporn@naillog.app",
    hospitals: [],
    systemAdmin: true,
    status: "Active",
  },
  {
    initials: "PS",
    avatarColor: "pink",
    name: "Dr. Peerada Sermswan",
    email: "peerada.s@bangkokskin.co.th",
    hospitals: [
      "Bangkok Skin Hospital · Doctor",
      "Chiang Mai Dermatology Centre · Doctor",
    ],
    systemAdmin: false,
    status: "Active",
  },
  {
    initials: "SP",
    avatarColor: "pink",
    name: "Somsak Praset",
    email: "somsak.p@bangkokskin.co.th",
    hospitals: ["Bangkok Skin Hospital · Hospital admin"],
    systemAdmin: false,
    status: "Active",
  },
  {
    initials: "KW",
    avatarColor: "orange",
    name: "Kittipong Wongsa",
    email: "kittipong.w@cmderm.org",
    hospitals: [
      "Chiang Mai Dermatology Centre · Hospital staff",
      "Bangkok Skin Hospital · Doctor",
    ],
    systemAdmin: false,
    status: "Active",
  },
  {
    initials: "JS",
    avatarColor: "pink",
    name: "Jiraporn Saetang",
    email: "jiraporn@pisc.co.th",
    hospitals: [
      "Phuket International Skin Clinic · Doctor",
      "Hat Yai Skin Centre · Hospital admin",
    ],
    systemAdmin: false,
    status: "Active",
  },
  {
    initials: "PB",
    avatarColor: "orange",
    name: "Prasit Boonyarat",
    email: "prasit.b@hatyaiskin.com",
    hospitals: ["Hat Yai Skin Centre · Doctor"],
    systemAdmin: false,
    status: "Disabled",
  },
];
