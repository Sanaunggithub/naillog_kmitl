import { notFound } from "next/navigation";
import PhotoLogSessionSavedPage from "@/features/photo-logs/components/PhotoLogSessionSavedPage";
import { getClinicalPatient } from "@/features/patients/data/clinical-patients";

export default async function SavedPhotoLogRoute({
  searchParams,
}: {
  searchParams: Promise<{ patientId?: string | string[] }>;
}) {
  const { patientId } = await searchParams;
  const patient = getClinicalPatient(
    typeof patientId === "string" ? patientId : undefined,
  );
  if (!patient) notFound();

  return <PhotoLogSessionSavedPage patient={patient} />;
}
