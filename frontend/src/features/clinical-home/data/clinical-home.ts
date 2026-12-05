export const CLINICAL_HOME_PROFILE = {
  initials: "PS",
  displayName: "Dr. Peerada Sermswan",
};

export const CLINICAL_HOME_HOSPITAL = {
  name: "Bangkok Skin Hospital",
  role: "Doctor",
};

type ClinicalHomeLink = {
  label: string;
  description: string;
  icon: "calendar" | "patient" | "settings";
  href?: string;
};

export const CLINICAL_HOME_LINKS: ClinicalHomeLink[] = [
  {
    label: "Calendar",
    description: "Browse photos logged by date",
    icon: "calendar",
    href: "/doctor/calendar",
  },
  {
    label: "Patients",
    description: "Search records by name or HN",
    icon: "patient",
    href: "/doctor/patients",
  },
  {
    label: "Settings",
    description: "Profile and upload activity",
    icon: "settings",
    href: "/doctor/settings",
  },
];
