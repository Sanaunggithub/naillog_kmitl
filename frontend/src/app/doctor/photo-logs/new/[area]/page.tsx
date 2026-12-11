import PhotoLogRoutePage from "@/features/photo-logs/components/PhotoLogRoutePage";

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

  return (
    <PhotoLogRoutePage
      areaId={areaId}
      mode={typeof mode === "string" ? mode : undefined}
      patientId={typeof patientId === "string" ? patientId : undefined}
      returnTo={typeof returnTo === "string" ? returnTo : undefined}
    />
  );
}
