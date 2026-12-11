import { notFound } from "next/navigation";
import PhotoLogRoutePage from "@/features/photo-logs/components/PhotoLogRoutePage";
import { getPhotoLogArea } from "@/features/photo-logs/data/photo-log-creation";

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

  if (
    !area ||
    typeof patientId !== "string" ||
    !Number.isInteger(digit) ||
    digit < 1 ||
    digit > 5
  ) {
    notFound();
  }

  return (
    <PhotoLogRoutePage
      areaId={area.id}
      digit={digit}
      mode={typeof mode === "string" ? mode : undefined}
      patientId={patientId}
      returnTo={typeof returnTo === "string" ? returnTo : undefined}
    />
  );
}
