import { notFound } from "next/navigation";
import PatientPhotoLogAreaPage from "@/features/photo-logs/components/PatientPhotoLogAreaPage";
import {
  getPhotoLogArea,
  getPhotoLogMode,
} from "@/features/photo-logs/data/photo-log-creation";
import {
  getPatientPhotoLog,
} from "@/features/photo-logs/data/patient-photo-logs";
import { CLINICAL_PATIENTS } from "@/features/patients/data/clinical-patients";

type SearchParams = Promise<{
  mode?: string | string[];
}>;

export default async function PatientPhotoLogAreaRoute({
  params,
  searchParams,
}: {
  params: Promise<{ patientId: string; logId: string; area: string }>;
  searchParams: SearchParams;
}) {
  const { patientId, logId, area: areaId } = await params;
  const { mode } = await searchParams;
  const patient = CLINICAL_PATIENTS.find((entry) => entry.id === patientId);
  const log = getPatientPhotoLog(patientId, logId);
  const area = getPhotoLogArea(areaId);
  if (!patient || !log || !area) notFound();

  return (
    <PatientPhotoLogAreaPage
      area={area}
      log={log}
      mode={getPhotoLogMode(typeof mode === "string" ? mode : undefined)}
      patient={patient}
    />
  );
}
