import { notFound } from "next/navigation";
import PhotoLogCapturePage from "@/features/photo-logs/components/PhotoLogCapturePage";
import {
  getPhotoLogArea,
  getPhotoLogMode,
} from "@/features/photo-logs/data/photo-log-creation";

type PhotoLogSearchParams = Promise<{
  area?: string | string[];
  digit?: string | string[];
  mode?: string | string[];
}>;

export default async function PhotoLogCaptureRoute({
  searchParams,
}: {
  searchParams: PhotoLogSearchParams;
}) {
  const { area: areaId, digit: rawDigit, mode } = await searchParams;
  const area = typeof areaId === "string" ? getPhotoLogArea(areaId) : undefined;
  const digit = typeof rawDigit === "string" ? Number(rawDigit) : NaN;

  if (!area || !Number.isInteger(digit) || digit < 1 || digit > 5) {
    notFound();
  }

  return (
    <PhotoLogCapturePage
      area={area}
      digit={digit}
      mode={getPhotoLogMode(typeof mode === "string" ? mode : undefined)}
    />
  );
}
