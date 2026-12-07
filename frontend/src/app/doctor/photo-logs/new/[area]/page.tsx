import { notFound } from "next/navigation";
import PhotoLogDigitPickerPage from "@/features/photo-logs/components/PhotoLogDigitPickerPage";
import {
  getPhotoLogArea,
  getPhotoLogMode,
} from "@/features/photo-logs/data/photo-log-creation";
import { getClinicalPatient } from "@/features/patients/data/clinical-patients";

type PhotoLogRouteParams = Promise<{
  area: string;
}>;

type PhotoLogSearchParams = Promise<{
  mode?: string | string[];
  patientId?: string | string[];
  returnTo?: string | string[];
}>;

export default async function PhotoLogDigitRoute({
  params,
  searchParams,
}: {
  params: PhotoLogRouteParams;
  searchParams: PhotoLogSearchParams;
}) {
  const [{ area: areaId }, { mode, patientId, returnTo }] = await Promise.all([
    params,
    searchParams,
  ]);
  const area = getPhotoLogArea(areaId);
  const patient = getClinicalPatient(
    typeof patientId === "string" ? patientId : undefined,
  );

  if (!area || !patient) notFound();

  return (
    <PhotoLogDigitPickerPage
      area={area}
      mode={getPhotoLogMode(typeof mode === "string" ? mode : undefined)}
      patient={patient}
      returnToProfile={returnTo === "profile"}
    />
  );
}
