import { notFound } from "next/navigation";
import PatientPhotoLogsPage from "@/features/photo-logs/components/PatientPhotoLogsPage";
import { getPatientPhotoLogs } from "@/features/photo-logs/data/patient-photo-logs";
import { CLINICAL_PATIENTS } from "@/features/patients/data/clinical-patients";

export default async function PatientPhotoLogsRoute({
  params,
}: {
  params: Promise<{ patientId: string }>;
}) {
  const { patientId } = await params;
  const patient = CLINICAL_PATIENTS.find((entry) => entry.id === patientId);
  if (!patient) notFound();

  return (
    <PatientPhotoLogsPage
      logs={getPatientPhotoLogs(patient.id)}
      patient={patient}
    />
  );
}
