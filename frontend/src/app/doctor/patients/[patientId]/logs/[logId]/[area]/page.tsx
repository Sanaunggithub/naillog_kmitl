import { notFound } from "next/navigation";
import PatientPhotoLogAreaClient from "@/features/photo-logs/components/PatientPhotoLogAreaRoute";
import { getPhotoLogArea } from "@/features/photo-logs/data/photo-log-creation";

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
  if (!getPhotoLogArea(areaId)) notFound();

  return (
    <PatientPhotoLogAreaClient
      areaId={areaId}
      logId={logId}
      mode={typeof mode === "string" ? mode : undefined}
      patientId={patientId}
    />
  );
}
