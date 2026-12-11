import type { ReactNode } from "react";
import { AdminSessionProvider } from "@/components/layouts/admin-session";

export default function SystemAdminLayout({ children }: { children: ReactNode }) {
  return <AdminSessionProvider interfaceName="system_admin_web">{children}</AdminSessionProvider>;
}
