import PhotoLogCreationPage from "@/features/photo-logs/components/PhotoLogCreationPage";
import { getPhotoLogMode } from "@/features/photo-logs/data/photo-log-creation";

type PhotoLogSearchParams = Promise<{
  mode?: string | string[];
}>;

export default async function NewPhotoLogRoute({
  searchParams,
}: {
  searchParams: PhotoLogSearchParams;
}) {
  const { mode } = await searchParams;

  return (
    <PhotoLogCreationPage
      initialMode={getPhotoLogMode(typeof mode === "string" ? mode : undefined)}
    />
  );
}
