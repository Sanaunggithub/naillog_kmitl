import { notFound } from "next/navigation";
import PhotoLogCreationPage from "@/features/photo-logs/components/PhotoLogCreationPage";
import { getPhotoLogMode } from "@/features/photo-logs/data/photo-log-creation";
import { getClinicalPatient } from "@/features/patients/data/clinical-patients";

type PhotoLogSearchParams = Promise<{
  mode?: string | string[];
  patientId?: string | string[];
  returnTo?: string | string[];
}>;

export default async function NewPhotoLogRoute({
  searchParams,
}: {
  searchParams: PhotoLogSearchParams;
}) {
  const { mode, patientId, returnTo } = await searchParams;
  const patient = getClinicalPatient(
    typeof patientId === "string" ? patientId : undefined,
  );
  if (!patient) notFound();

  return (
    <PhotoLogCreationPage
      initialMode={getPhotoLogMode(typeof mode === "string" ? mode : undefined)}
      patient={patient}
      returnToProfile={returnTo === "profile"}
    />
  );
}
