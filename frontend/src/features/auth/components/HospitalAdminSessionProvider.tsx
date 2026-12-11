"use client";

import { createContext, useContext, type ReactNode } from "react";

export interface HospitalAdminAccount {
  displayName: string;
  initials: string;
  hospitalName: string | null;
}

const HospitalAdminSessionContext = createContext<HospitalAdminAccount | null>(
  null,
);

export function HospitalAdminSessionProvider({
  account,
  children,
}: {
  account: HospitalAdminAccount;
  children: ReactNode;
}) {
  return (
    <HospitalAdminSessionContext.Provider value={account}>
      {children}
    </HospitalAdminSessionContext.Provider>
  );
}

export function useHospitalAdminAccount() {
  return useContext(HospitalAdminSessionContext);
}
