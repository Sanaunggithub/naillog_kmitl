import { notFound } from "next/navigation";
import PhotoLogDigitPickerPage from "@/features/photo-logs/components/PhotoLogDigitPickerPage";
import {
  getPhotoLogArea,
  getPhotoLogMode,
} from "@/features/photo-logs/data/photo-log-creation";

type PhotoLogRouteParams = Promise<{
  area: string;
}>;

type PhotoLogSearchParams = Promise<{
  mode?: string | string[];
}>;

export default async function PhotoLogDigitRoute({
  params,
  searchParams,
}: {
  params: PhotoLogRouteParams;
  searchParams: PhotoLogSearchParams;
}) {
  const [{ area: areaId }, { mode }] = await Promise.all([
    params,
    searchParams,
  ]);
  const area = getPhotoLogArea(areaId);

  if (!area) notFound();

  return (
    <PhotoLogDigitPickerPage
      area={area}
      mode={getPhotoLogMode(typeof mode === "string" ? mode : undefined)}
    />
  );
}
