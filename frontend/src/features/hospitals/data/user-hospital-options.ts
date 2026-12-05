export type UserHospitalOption = {
  id: string;
  name: string;
  location: string;
  roles: string[];
};

export const USER_HOSPITAL_OPTIONS: UserHospitalOption[] = [
  {
    id: "bangkok-skin-hospital",
    name: "Bangkok Skin Hospital",
    location: "Ratchathewi, Bangkok",
    roles: ["Doctor", "Hospital admin"],
  },
  {
    id: "chiang-mai-dermatology-centre",
    name: "Chiang Mai Dermatology Centre",
    location: "Mueang, Chiang Mai",
    roles: ["Doctor"],
  },
];
