import { notFound } from "next/navigation";
import PatientPhotoLogDetailPage from "@/features/photo-logs/components/PatientPhotoLogDetailPage";
import {
  getPatientPhotoLog,
} from "@/features/photo-logs/data/patient-photo-logs";
import { CLINICAL_PATIENTS } from "@/features/patients/data/clinical-patients";
import { getPhotoLogMode } from "@/features/photo-logs/data/photo-log-creation";

type SearchParams = Promise<{
  mode?: string | string[];
}>;

export default async function PatientPhotoLogDetailRoute({
  params,
  searchParams,
}: {
  params: Promise<{ patientId: string; logId: string }>;
  searchParams: SearchParams;
}) {
  const { patientId, logId } = await params;
  const { mode } = await searchParams;
  const patient = CLINICAL_PATIENTS.find((entry) => entry.id === patientId);
  const log = getPatientPhotoLog(patientId, logId);
  if (!patient || !log) notFound();

  return (
    <PatientPhotoLogDetailPage
      initialMode={getPhotoLogMode(typeof mode === "string" ? mode : undefined)}
      log={log}
      patient={patient}
    />
  );
}
