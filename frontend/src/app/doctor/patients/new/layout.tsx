import type { ReactNode } from "react";
import { PatientCreationProvider } from "@/features/patients/components/PatientCreationProvider";

export default function NewPatientFlowLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return <PatientCreationProvider>{children}</PatientCreationProvider>;
}
