import { notFound } from "next/navigation";
import PatientPhotoGalleryPage from "@/features/photo-logs/components/PatientPhotoGalleryPage";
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

export default async function PatientPhotoGalleryRoute({
  params,
  searchParams,
}: {
  params: Promise<{
    patientId: string;
    logId: string;
    area: string;
    digit: string;
  }>;
  searchParams: SearchParams;
}) {
  const { patientId, logId, area: areaId, digit: rawDigit } = await params;
  const { mode } = await searchParams;
  const patient = CLINICAL_PATIENTS.find((entry) => entry.id === patientId);
  const log = getPatientPhotoLog(patientId, logId);
  const area = getPhotoLogArea(areaId);
  const digit = Number(rawDigit);
  if (
    !patient ||
    !log ||
    !area ||
    !Number.isInteger(digit) ||
    digit < 1 ||
    digit > 5
  ) {
    notFound();
  }

  return (
    <PatientPhotoGalleryPage
      areaId={area.id}
      digit={digit}
      initialMode={getPhotoLogMode(typeof mode === "string" ? mode : undefined)}
      logId={log.id}
      patient={patient}
    />
  );
}
