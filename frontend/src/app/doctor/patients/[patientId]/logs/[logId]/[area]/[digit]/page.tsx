import { notFound } from "next/navigation";
import PatientPhotoGalleryClient from "@/features/photo-logs/components/PatientPhotoGalleryRoute";
import { getPhotoLogArea } from "@/features/photo-logs/data/photo-log-creation";

type SearchParams = Promise<{
  mode?: string | string[];
}>;

export default async function PatientPhotoGalleryRoute({
  params,
  searchParams,
}: {
  params: Promise<{
    patientId: string;
    logId: string;
    area: string;
    digit: string;
  }>;
  searchParams: SearchParams;
}) {
  const { patientId, logId, area: areaId, digit: rawDigit } = await params;
  const { mode } = await searchParams;
  const area = getPhotoLogArea(areaId);
  const digit = Number(rawDigit);
  if (!area || !Number.isInteger(digit) || digit < 1 || digit > 5) {
    notFound();
  }

  return (
    <PatientPhotoGalleryClient
      areaId={area.id}
      digit={digit}
      logId={logId}
      mode={typeof mode === "string" ? mode : undefined}
      patientId={patientId}
    />
  );
}
