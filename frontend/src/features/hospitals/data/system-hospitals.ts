export type SystemHospital = {
  name: string;
  address: string;
  phone: string;
  admins: number;
  doctors: number;
  staff: number;
  patients: number;
  status: "Active" | "Deleted";
};

export const SYSTEM_HOSPITALS: SystemHospital[] = [
  {
    name: "Bangkok Skin Hospital",
    address: "128 Phaya Thai Rd, Ratchathewi, Bangkok 10400",
    phone: "+66 2 245 1100",
    admins: 2,
    doctors: 4,
    staff: 2,
    patients: 1284,
    status: "Active",
  },
  {
    name: "Chiang Mai Dermatology Centre",
    address: "55 Huay Kaew Rd, Muang, Chiang Mai 50200",
    phone: "+66 53 210 455",
    admins: 1,
    doctors: 3,
    staff: 3,
    patients: 612,
    status: "Active",
  },
  {
    name: "Phuket International Skin Clinic",
    address: "9 Chalerm Prakiat Rd, Mueang, Phuket 83000",
    phone: "+66 76 360 999",
    admins: 1,
    doctors: 2,
    staff: 1,
    patients: 233,
    status: "Active",
  },
  {
    name: "Khon Kaen Hospital Dermatology",
    address: "54 Srichan Rd, Mueang, Khon Kaen 40000",
    phone: "+66 43 232 555",
    admins: 1,
    doctors: 5,
    staff: 4,
    patients: 941,
    status: "Active",
  },
];
