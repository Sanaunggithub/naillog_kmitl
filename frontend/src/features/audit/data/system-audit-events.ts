export type SystemAuditCategory =
  | "Users & roles"
  | "Invitations"
  | "Hospitals"
  | "Backups";

export type SystemAuditEvent = {
  id: string;
  timestamp: string;
  user: string;
  role: string;
  action: string;
  category: SystemAuditCategory;
  item: string;
  change: string;
};

export const SYSTEM_AUDIT_EVENTS: SystemAuditEvent[] = [
  {
    id: "audit-01",
    timestamp: "27 Oct 2026, 18:42",
    user: "Thanawat Klaisi",
    role: "System admin",
    action: "Role added",
    category: "Users & roles",
    item: "Bangkok Skin Hospital",
    change: "Dr. Peerada Sermswan: Doctor → Hospital admin",
  },
  {
    id: "audit-02",
    timestamp: "27 Oct 2026, 11:20",
    user: "Thanawat Klaisi",
    role: "System admin",
    action: "Invitation sent",
    category: "Invitations",
    item: "malee.k@cmderm.org",
    change: "Roles offered: Hospital admin",
  },
  {
    id: "audit-03",
    timestamp: "27 Oct 2026, 10:58",
    user: "Thanawat Klaisi",
    role: "System admin",
    action: "Hospital updated",
    category: "Hospitals",
    item: "Chiang Mai Dermatology Centre",
    change: "Contact phone updated",
  },
  {
    id: "audit-04",
    timestamp: "26 Oct 2026, 16:05",
    user: "Thanawat Klaisi",
    role: "System admin",
    action: "Role removed",
    category: "Users & roles",
    item: "Phuket International Skin Clinic",
    change: "Hospital staff role removed from Somsak Prasert",
  },
  {
    id: "audit-05",
    timestamp: "26 Oct 2026, 09:31",
    user: "Thanawat Klaisi",
    role: "System admin",
    action: "Invitation revoked",
    category: "Invitations",
    item: "somchai.p@example.org",
    change: "Invitation revoked by system admin",
  },
  {
    id: "audit-06",
    timestamp: "25 Oct 2026, 14:12",
    user: "Thanawat Klaisi",
    role: "System admin",
    action: "Hospital created",
    category: "Hospitals",
    item: "Khon Kaen Hospital Dermatology",
    change: "Hospital account created",
  },
  {
    id: "audit-07",
    timestamp: "24 Oct 2026, 08:50",
    user: "Thanawat Klaisi",
    role: "System admin",
    action: "Invitation accepted",
    category: "Invitations",
    item: "Bangkok Skin Hospital",
    change: "Nattapong Kittisak joined as Hospital staff",
  },
  {
    id: "audit-08",
    timestamp: "22 Oct 2026, 17:40",
    user: "Thanawat Klaisi",
    role: "System admin",
    action: "Backup failed",
    category: "Backups",
    item: "Database and photo storage",
    change: "Automatic retry completed successfully",
  },
  {
    id: "audit-09",
    timestamp: "20 Oct 2026, 10:02",
    user: "Thanawat Klaisi",
    role: "System admin",
    action: "Account enabled",
    category: "Users & roles",
    item: "Dr. Anan Rattanakul",
    change: "User account re-enabled",
  },
  {
    id: "audit-10",
    timestamp: "18 Oct 2026, 13:25",
    user: "Thanawat Klaisi",
    role: "System admin",
    action: "Retention updated",
    category: "Backups",
    item: "Naillog platform backups",
    change: "Monthly retention changed to 12 backups",
  },
];
