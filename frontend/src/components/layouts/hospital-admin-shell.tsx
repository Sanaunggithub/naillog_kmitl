"use client";

import type { ReactNode } from "react";
import { AdminSidebar, type AdminNavItem } from "@/components/layouts/admin-sidebar";
import { useHospitalAdminAccount } from "@/features/auth/components/HospitalAdminSessionProvider";

const NAV_ITEMS: AdminNavItem[] = [
  { label: "Users", href: "/hospital-admin/users", icon: "users" },
  { label: "Invitations", href: "/hospital-admin/invitations", icon: "mail" },
  { label: "Patients", href: "/hospital-admin/patients", icon: "patients" },
  { label: "Hospital settings", href: "/hospital-admin/settings", icon: "settings" },
  { label: "Audit log", href: "/hospital-admin/audit-log", icon: "audit" },
];

export function HospitalAdminShell({ activeHref, children }: { activeHref: string; children: ReactNode }) {
  const account = useHospitalAdminAccount();
  return <div className="flex min-h-screen bg-[#faf8f5] max-md:flex-col">
    <AdminSidebar activeHref={activeHref} navItems={NAV_ITEMS} sectionLabel="Hospital admin"
      workspaceAction="Switch hospital" workspaceName={account?.hospitalName ?? "Current hospital"}
      profileName={account?.displayName} profileInitials={account?.initials} />
    <main className="min-w-0 flex-1 px-[26px] pb-10 pt-[23px] max-md:px-4">{children}</main>
  </div>;
}

export function ListSkeleton() {
  return <div aria-label="Loading" role="status" className="mt-5 space-y-3">
    {[1, 2, 3].map((row) => <div key={row} className="h-12 animate-pulse rounded-lg bg-[#e5dfdb]" />)}
  </div>;
}

export const bangkokDateTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok",
});
