"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

export type PatientDraft = {
  hospitalNumber: string;
  firstName: string;
  lastName: string;
  gender: "" | "Male" | "Female" | "Other";
  dateOfBirth: string;
  nationality: string;
  phone: string;
  email: string;
  profilePhoto: File | null;
};

type PatientCreationContextValue = {
  draft: PatientDraft;
  updateDraft: (values: Partial<PatientDraft>) => void;
};

const INITIAL_DRAFT: PatientDraft = {
  hospitalNumber: "",
  firstName: "",
  lastName: "",
  gender: "",
  dateOfBirth: "",
  nationality: "Thai",
  phone: "",
  email: "",
  profilePhoto: null,
};

const PatientCreationContext =
  createContext<PatientCreationContextValue | null>(null);

export function PatientCreationProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [draft, setDraft] = useState(INITIAL_DRAFT);

  function updateDraft(values: Partial<PatientDraft>) {
    setDraft((currentDraft) => ({ ...currentDraft, ...values }));
  }

  return (
    <PatientCreationContext.Provider value={{ draft, updateDraft }}>
      {children}
    </PatientCreationContext.Provider>
  );
}

export function usePatientCreation() {
  const context = useContext(PatientCreationContext);
  if (!context) {
    throw new Error(
      "usePatientCreation must be used within PatientCreationProvider",
    );
  }
  return context;
}
