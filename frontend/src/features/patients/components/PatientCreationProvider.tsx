"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export type PatientDraft = {
  hospitalNumber: string;
  /**
   * The next-HN preview that was filled into hospitalNumber automatically.
   * While hospitalNumber still equals it, saving omits the HN so the server
   * allocates the number under its lock (two users can share one preview).
   */
  autoHospitalNumber: string;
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
  /** False until a draft saved in this tab has been restored after mount. */
  restored: boolean;
  updateDraft: (values: Partial<PatientDraft>) => void;
  /** Forgets the draft saved in this tab. */
  clearDraft: () => void;
};

const INITIAL_DRAFT: PatientDraft = {
  hospitalNumber: "",
  autoHospitalNumber: "",
  firstName: "",
  lastName: "",
  gender: "",
  dateOfBirth: "",
  nationality: "Thailand",
  phone: "",
  email: "",
  profilePhoto: null,
};

// The text fields survive a reload of the consent step (per tab only); the
// photo File cannot be stored and must be chosen again after a reload.
const STORAGE_KEY = "naillog.newPatientDraft";
const TEXT_FIELDS = [
  "hospitalNumber",
  "autoHospitalNumber",
  "firstName",
  "lastName",
  "gender",
  "dateOfBirth",
  "nationality",
  "phone",
  "email",
] as const;

function readStoredDraft(): Partial<PatientDraft> {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const stored: unknown = JSON.parse(raw);
    if (typeof stored !== "object" || stored === null) return {};
    const values: Partial<Record<(typeof TEXT_FIELDS)[number], string>> = {};
    for (const field of TEXT_FIELDS) {
      const value = (stored as Record<string, unknown>)[field];
      if (typeof value === "string") values[field] = value;
    }
    if (
      values.gender !== undefined &&
      !["", "Male", "Female", "Other"].includes(values.gender)
    ) {
      delete values.gender;
    }
    return values as Partial<PatientDraft>;
  } catch {
    return {};
  }
}

function storeDraft(draft: PatientDraft) {
  try {
    const values = Object.fromEntries(
      TEXT_FIELDS.map((field) => [field, draft[field]]),
    );
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(values));
  } catch {
    // Storage unavailable: the draft still lives in memory.
  }
}

const PatientCreationContext =
  createContext<PatientCreationContextValue | null>(null);

export function PatientCreationProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [draft, setDraft] = useState(INITIAL_DRAFT);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    setDraft((current) => ({ ...current, ...readStoredDraft() }));
    setRestored(true);
  }, []);

  useEffect(() => {
    if (restored) storeDraft(draft);
  }, [draft, restored]);

  const updateDraft = useCallback((values: Partial<PatientDraft>) => {
    setDraft((currentDraft) => ({ ...currentDraft, ...values }));
  }, []);

  // Called once the patient is saved, just before leaving the flow; the
  // in-memory draft stays so the page doesn't flash "missing details".
  const clearDraft = useCallback(() => {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Storage unavailable: nothing to clear.
    }
  }, []);

  return (
    <PatientCreationContext.Provider
      value={{ draft, restored, updateDraft, clearDraft }}
    >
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
