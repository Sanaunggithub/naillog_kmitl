import PatientPhotoLogDetailClient from "@/features/photo-logs/components/PatientPhotoLogDetailRoute";

type SearchParams = Promise<{
  mode?: string | string[];
}>;

export default async function PatientPhotoLogDetailPageRoute({
  params,
  searchParams,
}: {
  params: Promise<{ patientId: string; logId: string }>;
  searchParams: SearchParams;
}) {
  const { patientId, logId } = await params;
  const { mode } = await searchParams;

  return (
    <PatientPhotoLogDetailClient
      initialMode={typeof mode === "string" ? mode : undefined}
      logId={logId}
      patientId={patientId}
    />
  );
}
