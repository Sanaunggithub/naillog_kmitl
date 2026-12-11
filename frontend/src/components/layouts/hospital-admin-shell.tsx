"use client";

import type { ReactNode } from "react";
import { AdminSidebar } from "@/components/layouts/admin-sidebar";

export function HospitalAdminShell({ children }: { children: ReactNode }) {
  return <div className="flex min-h-screen bg-[#faf8f5] max-md:flex-col">
    <AdminSidebar />
    <main className="min-w-0 flex-1 px-[26px] pb-10 pt-[27px] max-md:px-4">{children}</main>
  </div>;
}

export const bangkokDateTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok",
});
