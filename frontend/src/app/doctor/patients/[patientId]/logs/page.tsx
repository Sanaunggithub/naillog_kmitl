import PatientPhotoLogsClient from "@/features/photo-logs/components/PatientPhotoLogsRoute";

export default async function PatientPhotoLogsPageRoute({
  params,
}: {
  params: Promise<{ patientId: string }>;
}) {
  const { patientId } = await params;

  return <PatientPhotoLogsClient patientId={patientId} />;
}
