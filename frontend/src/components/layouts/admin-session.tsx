"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { getMe, type AuthMeResponse } from "@/features/auth/api/get-me";
import { clearClinicalIdentity } from "@/features/clinical-home/hooks/useClinicalIdentity";

export type AdminInterface = "hospital_admin_web" | "system_admin_web";
export type AdminSession = AuthMeResponse & { interface: AdminInterface };

type SessionState = { status: "loading" | "ready" | "error"; session: AdminSession | null; clear: () => void };
const AdminSessionContext = createContext<SessionState | null>(null);

export function AdminSessionProvider({ children, interfaceName }: { children: ReactNode; interfaceName: AdminInterface }) {
  const pathname = usePathname();
  const home = interfaceName === "system_admin_web" ? "/system-admin" : "/hospital-admin";
  const enabled = pathname !== home;
  const [state, setState] = useState<Omit<SessionState, "clear">>({ status: "loading", session: null });
  const generation = useRef(0);
  const pending = useRef<Promise<AuthMeResponse> | null>(null);
  const clear = useCallback(() => {
    generation.current += 1;
    pending.current = null;
    clearClinicalIdentity();
    setState({ status: "error", session: null });
  }, []);

  useEffect(() => {
    if (!enabled) {
      pending.current = null;
      return;
    }
    const request = ++generation.current;
    setState({ status: "loading", session: null });
    pending.current ??= getMe();
    pending.current.then((value) => {
      if (value.interface !== interfaceName) {
        throw new Error("Authentication service returned an invalid admin context.");
      }
      if (request === generation.current) setState({ status: "ready", session: { ...value, interface: interfaceName } });
    }).catch((error: unknown) => {
      if (request === generation.current) {
        console.error("Unable to load admin account.", error);
        setState({ status: "error", session: null });
      }
    });
    return () => { generation.current += 1; };
  }, [enabled, interfaceName]);

  return <AdminSessionContext.Provider value={{ ...state, clear }}>{children}</AdminSessionContext.Provider>;
}

export function useAdminSession() {
  const context = useContext(AdminSessionContext);
  if (!context) throw new Error("AdminSidebar requires AdminSessionProvider.");
  return context;
}
