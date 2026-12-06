import type { ReactNode } from "react";
import { PhotoLogSessionProvider } from "@/features/photo-logs/components/PhotoLogSessionProvider";

export default function NewPhotoLogLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <PhotoLogSessionProvider>{children}</PhotoLogSessionProvider>;
}
