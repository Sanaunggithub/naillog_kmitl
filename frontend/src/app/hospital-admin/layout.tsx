import type { ReactNode } from "react";
import { AdminSessionProvider } from "@/components/layouts/admin-session";

export default function HospitalAdminLayout({ children }: { children: ReactNode }) {
  return <AdminSessionProvider interfaceName="hospital_admin_web">{children}</AdminSessionProvider>;
}
