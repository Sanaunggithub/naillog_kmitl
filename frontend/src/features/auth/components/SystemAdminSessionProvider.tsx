"use client";

import { createContext, useContext, type ReactNode } from "react";

export interface SystemAdminAccount {
  displayName: string;
  email: string | null;
  initials: string;
}

const SystemAdminSessionContext = createContext<SystemAdminAccount | null>(
  null,
);

export function SystemAdminSessionProvider({
  account,
  children,
}: {
  account: SystemAdminAccount;
  children: ReactNode;
}) {
  return (
    <SystemAdminSessionContext.Provider value={account}>
      {children}
    </SystemAdminSessionContext.Provider>
  );
}

export function useSystemAdminAccount() {
  return useContext(SystemAdminSessionContext);
}
