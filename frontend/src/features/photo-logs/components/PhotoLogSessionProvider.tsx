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
export type PhotoRotation = 0 | 90 | 180 | 270;

export type PhotoCropRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type PhotoCropSettings = {
  version: 1;
  rotation: PhotoRotation;
  crop: PhotoCropRect | null;
  aspectRatio: PhotoCropRatio;
};

export type PhotoLogSessionPhoto = {
  id: string;
  file: File;
  src: string;
  fileName: string;
  areaId: PhotoLogAreaId;
  digit: number;
  mode: PhotoLogMode;
  origin: "Camera" | "Gallery";
  takenAt: string;
  idempotencyKey: string;
  cropSettings: PhotoCropSettings;
  uploaded: boolean;
  uploadUncertain: boolean;
};

type PhotoLogSessionValue = {
  photos: PhotoLogSessionPhoto[];
  addPhotos: (
    files: File[],
    areaId: PhotoLogAreaId,
    digit: number,
    mode: PhotoLogMode,
    origin: "Camera" | "Gallery",
    takenAt?: string,
  ) => number;
  removePhoto: (photoId: string) => void;
  markPhotoUploaded: (photoId: string) => void;
  markPhotoUploadUncertain: (photoId: string) => void;
  updatePhoto: (
    photoId: string,
    cropSettings: PhotoCropSettings,
  ) => void;
  getUploadSessionId: () => string;
  completeUploadSession: () => void;
};

const PhotoLogSessionContext = createContext<PhotoLogSessionValue | null>(null);

function getGalleryTakenAt(file: File) {
  const addedAt = Date.now();
  const lastModified = file.lastModified;

  // Missing, zero, invalid, or future lastModified values fall back to when added.
  // lastModified can reflect copy/edit time; EXIF DateTimeOriginal is a future improvement.
  if (
    typeof lastModified !== "number" ||
    !Number.isFinite(lastModified) ||
    lastModified <= 0 ||
    lastModified > addedAt
  ) {
    return new Date(addedAt).toISOString();
  }

  return new Date(lastModified).toISOString();
}

export function PhotoLogSessionProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [photos, setPhotos] = useState<PhotoLogSessionPhoto[]>([]);
  const objectUrls = useRef(new Set<string>());
  const nextId = useRef(0);
  const uploadSessionId = useRef<string | null>(null);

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
    takenAt?: string,
  ) {
    const imageFiles = files.filter((file) => file.type.startsWith("image/"));

    const newPhotos: PhotoLogSessionPhoto[] = imageFiles.map((file) => {
      const src = URL.createObjectURL(file);
      objectUrls.current.add(src);

      return {
        id: `photo-${Date.now()}-${nextId.current++}`,
        file,
        src,
        fileName: file.name,
        areaId,
        digit,
        mode,
        origin,
        takenAt: takenAt ?? getGalleryTakenAt(file),
        idempotencyKey: crypto.randomUUID(),
        cropSettings: {
          version: 1,
          rotation: 0,
          crop: null,
          aspectRatio: "free",
        },
        uploaded: false,
        uploadUncertain: false,
      };
    });

    if (newPhotos.length > 0) {
      setPhotos((currentPhotos) => [...currentPhotos, ...newPhotos]);
    }

    return newPhotos.length;
  }

  function removePhoto(photoId: string) {
    const photoToRemove = photos.find((photo) => photo.id === photoId);
    if (photoToRemove && !photoToRemove.uploaded && !photoToRemove.uploadUncertain) {
      URL.revokeObjectURL(photoToRemove.src);
      objectUrls.current.delete(photoToRemove.src);
    }

    setPhotos((currentPhotos) => {
      return currentPhotos.filter(
        (photo) =>
          photo.id !== photoId || photo.uploaded || photo.uploadUncertain,
      );
    });
  }

  function markPhotoUploaded(photoId: string) {
    setPhotos((currentPhotos) =>
      currentPhotos.map((photo) =>
        photo.id === photoId
          ? { ...photo, uploaded: true, uploadUncertain: false }
          : photo,
      ),
    );
  }

  function markPhotoUploadUncertain(photoId: string) {
    setPhotos((currentPhotos) =>
      currentPhotos.map((photo) =>
        photo.id === photoId ? { ...photo, uploadUncertain: true } : photo,
      ),
    );
  }

  function updatePhoto(
    photoId: string,
    cropSettings: PhotoCropSettings,
  ) {
    const photo = photos.find((current) => current.id === photoId);
    if (!photo) {
      throw new Error("The photo is no longer available in this session.");
    }
    if (photo.uploaded || photo.uploadUncertain) {
      throw new Error("Photos with a confirmed or uncertain upload cannot be edited.");
    }

    setPhotos((currentPhotos) =>
      currentPhotos.map((photo) =>
        photo.id === photoId
          ? {
              ...photo,
              cropSettings,
            }
          : photo,
      ),
    );
  }

  function getUploadSessionId() {
    uploadSessionId.current ??= crypto.randomUUID();
    return uploadSessionId.current;
  }

  function completeUploadSession() {
    uploadSessionId.current = null;
  }

  return (
    <PhotoLogSessionContext.Provider
      value={{
        photos,
        addPhotos,
        removePhoto,
        markPhotoUploaded,
        markPhotoUploadUncertain,
        updatePhoto,
        getUploadSessionId,
        completeUploadSession,
      }}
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
