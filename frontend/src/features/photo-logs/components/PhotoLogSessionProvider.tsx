"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  PhotoLogAreaId,
  PhotoLogMode,
} from "@/features/photo-logs/data/photo-log-creation";

export type PhotoCropRatio = "free" | "square" | "3:4" | "4:3";

export type PhotoLogSessionPhoto = {
  id: string;
  src: string;
  fileName: string;
  areaId: PhotoLogAreaId;
  digit: number;
  mode: PhotoLogMode;
  origin: "Camera" | "Gallery";
  cropRatio: PhotoCropRatio;
  rotation: number;
  cropApplied: boolean;
};

type PhotoLogSessionValue = {
  photos: PhotoLogSessionPhoto[];
  addPhotos: (
    files: File[],
    areaId: PhotoLogAreaId,
    digit: number,
    mode: PhotoLogMode,
    origin: "Camera" | "Gallery",
  ) => number;
  removePhoto: (photoId: string) => void;
  updatePhoto: (
    photoId: string,
    file: File,
    changes: Pick<PhotoLogSessionPhoto, "cropRatio" | "rotation">,
  ) => void;
};

const PhotoLogSessionContext = createContext<PhotoLogSessionValue | null>(null);

export function PhotoLogSessionProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [photos, setPhotos] = useState<PhotoLogSessionPhoto[]>([]);
  const objectUrls = useRef(new Set<string>());
  const nextId = useRef(0);

  useEffect(
    () => () => {
      objectUrls.current.forEach((url) => URL.revokeObjectURL(url));
      objectUrls.current.clear();
    },
    [],
  );

  function addPhotos(
    files: File[],
    areaId: PhotoLogAreaId,
    digit: number,
    mode: PhotoLogMode,
    origin: "Camera" | "Gallery",
  ) {
    const imageFiles = files.filter((file) => file.type.startsWith("image/"));
    const newPhotos = imageFiles.map((file) => {
      const src = URL.createObjectURL(file);
      objectUrls.current.add(src);

      return {
        id: `photo-${Date.now()}-${nextId.current++}`,
        src,
        fileName: file.name,
        areaId,
        digit,
        mode,
        origin,
        cropRatio: "free" as const,
        rotation: 0,
        cropApplied: false,
      };
    });

    if (newPhotos.length > 0) {
      setPhotos((currentPhotos) => [...currentPhotos, ...newPhotos]);
    }

    return newPhotos.length;
  }

  function removePhoto(photoId: string) {
    const photoToRemove = photos.find((photo) => photo.id === photoId);
    if (photoToRemove) {
      URL.revokeObjectURL(photoToRemove.src);
      objectUrls.current.delete(photoToRemove.src);
    }

    setPhotos((currentPhotos) => {
      return currentPhotos.filter((photo) => photo.id !== photoId);
    });
  }

  function updatePhoto(
    photoId: string,
    file: File,
    changes: Pick<PhotoLogSessionPhoto, "cropRatio" | "rotation">,
  ) {
    const photoToUpdate = photos.find((photo) => photo.id === photoId);
    if (!photoToUpdate) {
      throw new Error("The photo is no longer available in this session.");
    }

    const src = URL.createObjectURL(file);
    objectUrls.current.add(src);
    URL.revokeObjectURL(photoToUpdate.src);
    objectUrls.current.delete(photoToUpdate.src);

    setPhotos((currentPhotos) =>
      currentPhotos.map((photo) =>
        photo.id === photoId
          ? {
              ...photo,
              ...changes,
              cropApplied: true,
              fileName: file.name,
              src,
            }
          : photo,
      ),
    );
  }

  return (
    <PhotoLogSessionContext.Provider
      value={{ photos, addPhotos, removePhoto, updatePhoto }}
    >
      {children}
    </PhotoLogSessionContext.Provider>
  );
}

export function usePhotoLogSession() {
  const context = useContext(PhotoLogSessionContext);
  if (!context) {
    throw new Error(
      "usePhotoLogSession must be used within PhotoLogSessionProvider",
    );
  }
  return context;
}
