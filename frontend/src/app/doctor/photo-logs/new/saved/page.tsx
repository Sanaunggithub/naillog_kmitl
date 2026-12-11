import { notFound } from "next/navigation";
import PhotoLogSessionSavedPage from "@/features/photo-logs/components/PhotoLogSessionSavedPage";

export default async function SavedPhotoLogRoute({
  searchParams,
}: {
  searchParams: Promise<{ patientId?: string | string[] }>;
}) {
  const { patientId } = await searchParams;
  if (typeof patientId !== "string") notFound();

  return <PhotoLogSessionSavedPage patientId={patientId} />;
}
