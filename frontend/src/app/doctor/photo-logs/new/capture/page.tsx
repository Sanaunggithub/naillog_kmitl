import { notFound } from "next/navigation";
import PhotoLogCapturePage from "@/features/photo-logs/components/PhotoLogCapturePage";
import {
  getPhotoLogArea,
  getPhotoLogMode,
} from "@/features/photo-logs/data/photo-log-creation";
import { getClinicalPatient } from "@/features/patients/data/clinical-patients";

type PhotoLogSearchParams = Promise<{
  area?: string | string[];
  digit?: string | string[];
  mode?: string | string[];
  patientId?: string | string[];
  returnTo?: string | string[];
}>;

export default async function PhotoLogCaptureRoute({
  searchParams,
}: {
  searchParams: PhotoLogSearchParams;
}) {
  const {
    area: areaId,
    digit: rawDigit,
    mode,
    patientId,
    returnTo,
  } = await searchParams;
  const area = typeof areaId === "string" ? getPhotoLogArea(areaId) : undefined;
  const digit = typeof rawDigit === "string" ? Number(rawDigit) : NaN;
  const patient = getClinicalPatient(
    typeof patientId === "string" ? patientId : undefined,
  );

  if (!area || !patient || !Number.isInteger(digit) || digit < 1 || digit > 5) {
    notFound();
  }

  return (
    <PhotoLogCapturePage
      area={area}
      digit={digit}
      mode={getPhotoLogMode(typeof mode === "string" ? mode : undefined)}
      patient={patient}
      returnToProfile={returnTo === "profile"}
    />
  );
}
