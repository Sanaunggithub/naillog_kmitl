import PhotoLogRoutePage from "@/features/photo-logs/components/PhotoLogRoutePage";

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

  return (
    <PhotoLogRoutePage
      mode={typeof mode === "string" ? mode : undefined}
      patientId={typeof patientId === "string" ? patientId : undefined}
      returnTo={typeof returnTo === "string" ? returnTo : undefined}
    />
  );
}
