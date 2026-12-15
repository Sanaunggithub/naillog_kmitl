export type AdminNavIcon =
  | "users" | "mail" | "patients" | "settings" | "audit"
  | "hospitals" | "roles" | "backups" | "export";

export type AdminNavItem = {
  label: string;
  href: string;
  icon: AdminNavIcon;
};

export const HOSPITAL_ADMIN_NAV: AdminNavItem[] = [
  { label: "Users", href: "/hospital-admin/users", icon: "users" },
  { label: "Invitations", href: "/hospital-admin/invitations", icon: "mail" },
  { label: "Patients", href: "/hospital-admin/patients", icon: "patients" },
  { label: "Photo export", href: "/hospital-admin/photo-export", icon: "export" },
  { label: "Hospital settings", href: "/hospital-admin/settings", icon: "settings" },
  { label: "Audit log", href: "/hospital-admin/audit-log", icon: "audit" },
];

export const SYSTEM_ADMIN_NAV: AdminNavItem[] = [
  { label: "Hospitals", href: "/system-admin/hospitals", icon: "hospitals" },
  { label: "Users & admin roles", href: "/system-admin/users", icon: "roles" },
  { label: "Invitations", href: "/system-admin/invitations", icon: "mail" },
  { label: "Backups", href: "/system-admin/backups", icon: "backups" },
  { label: "Audit log", href: "/system-admin/audit-log", icon: "audit" },
];
