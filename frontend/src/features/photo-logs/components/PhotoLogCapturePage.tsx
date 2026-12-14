"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import { ApiClientError } from "@/lib/api-client";
import PhotoLogPhotoEditor from "@/features/photo-logs/components/PhotoLogPhotoEditor";
import { uploadPatientPhoto } from "@/features/photo-logs/api/photo-uploads";
import {
  usePhotoLogSession,
  type PhotoCropSettings,
  type PhotoLogSessionPhoto,
} from "@/features/photo-logs/components/PhotoLogSessionProvider";
import type { ClinicalPatient } from "@/features/patients/data/clinical-patients";
import {
  getPhotoLogArea,
  getPhotoLogDigitName,
  PHOTO_LOG_AREAS,
  type PhotoLogArea,
  type PhotoLogAreaId,
  type PhotoLogMode,
} from "@/features/photo-logs/data/photo-log-creation";

function getCameraErrorMessage(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") {
      return "Camera access was blocked. Allow camera access in your browser settings, then try again.";
    }
    if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
      return "No camera was found. Connect a camera or add a photo from Gallery.";
    }
    if (error.name === "NotReadableError" || error.name === "TrackStartError") {
      return "The camera is in use by another app. Close it and try again.";
    }
  }

  return "Could not start the camera. Check your camera connection and try again.";
}

function SessionPhotoThumbnail({
  index,
  photo,
  onView,
  onRemove,
}: {
  index: number;
  photo: PhotoLogSessionPhoto;
  onView: () => void;
  onRemove: () => void;
}) {
  const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(
    null,
  );
  const crop = photo.cropSettings.crop ?? {
    x: 0,
    y: 0,
    width: 1,
    height: 1,
  };
  const isQuarterTurn =
    photo.cropSettings.rotation === 90 || photo.cropSettings.rotation === 270;
  const orientedWidth = imageSize
    ? isQuarterTurn
      ? imageSize.height
      : imageSize.width
    : 0;
  const orientedHeight = imageSize
    ? isQuarterTurn
      ? imageSize.width
      : imageSize.height
    : 0;
  const previewScale =
    imageSize && crop.width > 0 && crop.height > 0
      ? Math.max(
          1 / (orientedWidth * crop.width),
          1 / (orientedHeight * crop.height),
        )
      : 0;
  const imageStyle =
    imageSize && previewScale > 0
      ? {
          left: `${
            50 -
            (crop.x + crop.width / 2 - 0.5) * orientedWidth * previewScale * 100
          }%`,
          top: `${
            50 -
            (crop.y + crop.height / 2 - 0.5) * orientedHeight * previewScale * 100
          }%`,
          width: `${imageSize.width * previewScale * 100}%`,
          height: "auto",
          imageOrientation: "from-image" as const,
          transform: `translate(-50%, -50%) rotate(${photo.cropSettings.rotation}deg)`,
        }
      : {
          imageOrientation: "from-image" as const,
          transform: `rotate(${photo.cropSettings.rotation}deg)`,
        };

  return (
    <div className="relative size-[82px] shrink-0 overflow-hidden rounded-[12px] border border-[#d9d3cf] bg-[#dbe2e4] sm:size-[94px]">
      <img
        alt={`${photo.areaId.replace("-", " ")} digit ${photo.digit} photo`}
        className={
          imageSize && previewScale > 0
            ? "absolute select-none"
            : "size-full object-cover"
        }
        onLoad={(event) => {
          setImageSize({
            width: event.currentTarget.naturalWidth,
            height: event.currentTarget.naturalHeight,
          });
        }}
        src={photo.src}
        style={imageStyle}
      />
      <span className="absolute left-[5px] top-[5px] flex size-[19px] items-center justify-center rounded-full bg-[#211b17]/75 text-[10px] font-semibold text-white">
        {index}
      </span>
      <div className="absolute inset-x-0 bottom-0 flex justify-between bg-[#211b17]/65 px-[5px] py-[4px]">
        <button
          aria-label={`View photo ${index}`}
          className="flex size-[25px] items-center justify-center rounded-[7px] text-white transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40"
          disabled={photo.uploaded || photo.uploadUncertain}
          onClick={onView}
          type="button"
        >
          <ClinicalIcon className="size-[15px]" name="photo" />
        </button>
        <button
          aria-label={`Remove photo ${index}`}
          className="flex size-[25px] items-center justify-center rounded-[7px] text-white transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40"
          disabled={photo.uploaded || photo.uploadUncertain}
          onClick={onRemove}
          type="button"
        >
          <ClinicalIcon className="size-[15px]" name="trash" />
        </button>
      </div>
    </div>
  );
}

function ChangeDigitDialog({
  area,
  digit,
  mode,
  photos,
  onClose,
  onSwitch,
}: {
  area: PhotoLogArea;
  digit: number;
  mode: PhotoLogMode;
  photos: PhotoLogSessionPhoto[];
  onClose: () => void;
  onSwitch: (areaId: PhotoLogAreaId, digit: number, mode: PhotoLogMode) => void;
}) {
  const [nextAreaId, setNextAreaId] = useState<PhotoLogAreaId>(area.id);
  const [nextDigit, setNextDigit] = useState(digit);
  const [nextMode, setNextMode] = useState(mode);
  const nextArea = getPhotoLogArea(nextAreaId) ?? area;

  function countPhotos(
    areaId: PhotoLogAreaId,
    digitNumber: number,
    photoMode: PhotoLogMode,
  ) {
    return photos.filter(
      (photo) =>
        photo.areaId === areaId &&
        photo.digit === digitNumber &&
        photo.mode === photoMode,
    ).length;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center sm:px-5 sm:py-8">
      <section
        aria-labelledby="change-digit-title"
        aria-modal="true"
        className="max-h-[92vh] w-full max-w-[560px] overflow-y-auto rounded-t-[24px] bg-white px-[18px] pb-[18px] pt-[10px] text-[#211b17] shadow-2xl sm:rounded-[24px] sm:px-[22px] sm:pb-[22px] sm:pt-[19px]"
        role="dialog"
      >
        <div className="mx-auto mb-[14px] h-[4px] w-[38px] rounded-full bg-[#e5dfdb] sm:hidden" />
        <header className="flex items-center justify-between gap-4">
          <h2
            className="text-[17px] font-semibold sm:text-[18px]"
            id="change-digit-title"
          >
            Change digit &amp; mode
          </h2>
          <button
            aria-label="Close change digit and mode"
            className="flex size-[37px] items-center justify-center rounded-full border border-[#e5dfdb] text-[#625b56] hover:bg-[#faf8f5]"
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </header>

        <section className="mt-[16px]">
          <h3 className="mb-[7px] text-[10px] font-bold uppercase tracking-[0.1em] text-[#827a74] sm:text-[11px]">
            Imaging mode
          </h3>
          <div
            className="grid h-[39px] grid-cols-2 rounded-[12px] bg-[#faf8f5] p-[3px]"
            role="group"
            aria-label="Choose imaging mode"
          >
            {(["clinical", "dermoscope"] as const).map((option) => (
              <button
                aria-pressed={nextMode === option}
                className={`rounded-[9px] text-[12px] font-semibold transition ${
                  nextMode === option
                    ? "bg-[#d94b00] text-white"
                    : "text-[#625b56] hover:bg-white"
                }`}
                key={option}
                onClick={() => setNextMode(option)}
                type="button"
              >
                {option === "clinical" ? "Clinical" : "Dermoscope"}
              </button>
            ))}
          </div>
        </section>

        <section className="mt-[14px]">
          <h3 className="mb-[7px] text-[10px] font-bold uppercase tracking-[0.1em] text-[#827a74] sm:text-[11px]">
            Capture area
          </h3>
          <div className="grid grid-cols-2 gap-[7px]">
            {PHOTO_LOG_AREAS.map((option) => {
              const isSelected = nextAreaId === option.id;
              return (
                <button
                  aria-pressed={isSelected}
                  className={`flex h-[43px] items-center justify-center gap-[7px] rounded-[12px] border text-[12px] font-semibold transition ${
                    isSelected
                      ? "border-[#f45b0a] bg-[#fff0e8] text-[#d94b00]"
                      : "border-[#e5dfdb] bg-[#faf8f5] text-[#625b56] hover:bg-white"
                  }`}
                  key={option.id}
                  onClick={() => setNextAreaId(option.id)}
                  type="button"
                >
                  {option.label}
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="size-[6px] rounded-full bg-[#f45b0a]"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </section>

        <section className="mt-[14px]">
          <h3 className="mb-[7px] text-[10px] font-bold uppercase tracking-[0.1em] text-[#827a74] sm:text-[11px]">
            {nextArea.anatomy === "hand" ? "Finger" : "Toe"}
          </h3>
          <div className="grid grid-cols-5 gap-[6px]">
            {[1, 2, 3, 4, 5].map((number) => {
              const isSelected = nextDigit === number;
              const count = countPhotos(nextAreaId, number, nextMode);
              return (
                <button
                  aria-label={`${nextArea.digitLabel} ${number}${count ? `, ${count} photos` : ""}`}
                  aria-pressed={isSelected}
                  className={`relative flex h-[53px] flex-col items-center justify-center rounded-[11px] border text-[13px] font-semibold transition ${
                    isSelected
                      ? "border-[#d94b00] bg-[#d94b00] text-white"
                      : "border-[#e5dfdb] bg-[#faf8f5] text-[#211b17] hover:bg-white"
                  }`}
                  key={number}
                  onClick={() => setNextDigit(number)}
                  type="button"
                >
                  {number}
                  <span
                    className={`mt-[2px] text-[9px] font-medium ${
                      isSelected ? "text-white/85" : "text-[#827a74]"
                    }`}
                  >
                    {count ? `${count} photo${count === 1 ? "" : "s"}` : "—"}
                  </span>
                  {count > 0 && (
                    <span
                      aria-hidden="true"
                      className={`absolute right-[5px] top-[5px] size-[6px] rounded-full ${
                        isSelected ? "bg-white" : "bg-[#f45b0a]"
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
          <p className="mt-[7px] text-[10px] leading-[1.4] text-[#827a74] sm:text-[11px]">
            Dot = photos already taken for that area and mode. Digit 1 is the{" "}
            {nextArea.anatomy === "hand" ? "thumb" : "big toe"}.
          </p>
        </section>

        <button
          className="mt-[14px] h-[48px] w-full rounded-[14px] bg-[#d94b00] px-4 text-[13px] font-semibold text-white shadow-[0_8px_16px_rgba(181,66,0,0.15)] transition hover:bg-[#c94300] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
          onClick={() => onSwitch(nextAreaId, nextDigit, nextMode)}
          type="button"
        >
          Switch to {nextArea.label} · Digit {nextDigit}
        </button>
      </section>
    </div>
  );
}

export default function PhotoLogCapturePage({
  area,
  digit,
  mode,
  patient,
  returnToProfile,
}: {
  area: PhotoLogArea;
  digit: number;
  mode: PhotoLogMode;
  patient: ClinicalPatient;
  returnToProfile: boolean;
}) {
  const router = useRouter();
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const {
    photos,
    addPhotos,
    removePhoto,
    markPhotoUploaded,
    markPhotoUploadUncertain,
    updatePhoto,
    getUploadSessionId,
    completeUploadSession,
  } = usePhotoLogSession();
  const [showChangeDialog, setShowChangeDialog] = useState(false);
  const [showFilterAll, setShowFilterAll] = useState(false);
  const [flashOn, setFlashOn] = useState(false);
  const [cameraAttempt, setCameraAttempt] = useState(0);
  const [cameraStatus, setCameraStatus] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const [cameraError, setCameraError] = useState("");
  const [isCapturing, setIsCapturing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [editingPhoto, setEditingPhoto] =
    useState<PhotoLogSessionPhoto | null>(null);
  const [removingPhoto, setRemovingPhoto] =
    useState<PhotoLogSessionPhoto | null>(null);
  const [fileError, setFileError] = useState("");
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    if (editingPhoto) return;

    let cancelled = false;
    let stream: MediaStream | null = null;

    async function startCamera() {
      setCameraStatus("loading");
      setCameraError("");

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          "Live camera preview requires camera access over HTTPS or localhost. You can still add a photo from Gallery.",
        );
        setCameraStatus("error");
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: "environment" },
            height: { ideal: 1080 },
            width: { ideal: 1920 },
          },
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        const video = videoRef.current;
        if (!video) {
          stream.getTracks().forEach((track) => track.stop());
          throw new Error("Camera preview is not available on this page.");
        }

        video.srcObject = stream;
        stream.getVideoTracks().forEach((track) => {
          track.addEventListener(
            "ended",
            () => {
              if (!cancelled) {
                setCameraError("The camera stopped. Try starting the preview again.");
                setCameraStatus("error");
              }
            },
            { once: true },
          );
        });
      } catch (error) {
        if (cancelled) return;
        setCameraError(getCameraErrorMessage(error));
        setCameraStatus("error");
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [cameraAttempt, editingPhoto]);

  const currentDigitPhotos = photos.filter(
    (photo) => photo.areaId === area.id && photo.digit === digit,
  );
  const pendingPhotoCount = photos.filter((photo) => !photo.uploaded).length;
  const visiblePhotos = showFilterAll ? photos : currentDigitPhotos;
  const isHand = area.anatomy === "hand";

  function updateLocation(
    nextAreaId: PhotoLogAreaId,
    nextDigit: number,
    nextMode: PhotoLogMode,
  ) {
    if (isSaving) return;
    const query = new URLSearchParams({
      area: nextAreaId,
      digit: String(nextDigit),
      mode: nextMode,
      patientId: patient.id,
    });
    if (returnToProfile) query.set("returnTo", "profile");
    router.push(`/doctor/photo-logs/new/capture?${query.toString()}`);
    setShowChangeDialog(false);
  }

  function handlePhotoFiles(event: ChangeEvent<HTMLInputElement>) {
    if (isSaving) {
      event.currentTarget.value = "";
      return;
    }

    const selectedFiles = Array.from(event.currentTarget.files ?? []);
    const validCount = addPhotos(selectedFiles, area.id, digit, mode, "Gallery");

    if (validCount > 0) {
      setFileError("");
      setAnnouncement(
        `${validCount} photo${validCount === 1 ? "" : "s"} added to this preview session. Nothing has been uploaded.`,
      );
    } else if (selectedFiles.length > 0) {
      setFileError("Choose an image file to add to the photo session.");
      setAnnouncement("");
    }

    event.currentTarget.value = "";
  }

  async function capturePhoto() {
    if (isSaving) return;
    const video = videoRef.current;
    if (
      cameraStatus !== "ready" ||
      !video ||
      video.videoWidth === 0 ||
      video.videoHeight === 0
    ) {
      setFileError("Wait for the camera preview to start before taking a photo.");
      return;
    }

    const takenAt = new Date().toISOString();
    setIsCapturing(true);
    setFileError("");
    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not prepare the camera image.");
      context.drawImage(video, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (capturedBlob) => {
            if (capturedBlob) resolve(capturedBlob);
            else reject(new Error("Could not create an image from the preview."));
          },
          "image/jpeg",
          0.92,
        );
      });
      const file = new File(
        [blob],
        `naillog-${area.id}-${digit}-${Date.now()}.jpg`,
        { type: blob.type || "image/jpeg" },
      );
      const count = addPhotos([file], area.id, digit, mode, "Camera", takenAt);
      if (count !== 1) throw new Error("The captured image could not be added.");

      setAnnouncement(
        "Photo captured and added to this browser preview. Nothing has been uploaded.",
      );
    } catch (error) {
      setFileError(
        error instanceof Error
          ? error.message
          : "Could not capture a photo. Try again or choose one from Gallery.",
      );
      setAnnouncement("");
    } finally {
      setIsCapturing(false);
    }
  }

  function moveToDigit(nextDigit: number) {
    updateLocation(area.id, nextDigit, mode);
  }

  async function savePreviewSession() {
    const pendingPhotos = photos.filter((photo) => !photo.uploaded);
    if (pendingPhotos.length === 0 || isSaving) return;
    setIsSaving(true);
    setUploadProgress(0);
    setFileError("");
    setAnnouncement("");

    try {
      const clientSessionId = getUploadSessionId();
      for (let index = 0; index < pendingPhotos.length; index += 1) {
        setUploadProgress(index + 1);
        const photo = pendingPhotos[index];
        setAnnouncement(
          `Uploading photo ${index + 1} of ${pendingPhotos.length}…`,
        );
        try {
          await uploadPatientPhoto(patient.id, photo, clientSessionId);
          markPhotoUploaded(photo.id);
        } catch (error: unknown) {
          if (
            !(error instanceof ApiClientError) ||
            error.kind === "network" ||
            error.kind === "server"
          ) {
            markPhotoUploadUncertain(photo.id);
          }
          throw error;
        }
      }

      completeUploadSession();
      router.push(
        `/doctor/photo-logs/new/saved?patientId=${encodeURIComponent(patient.id)}`,
      );
    } catch (error: unknown) {
      if (error instanceof ApiClientError && error.status === 401) {
        router.replace("/login");
        return;
      }
      setFileError(
        error instanceof Error
          ? error.message
          : "Could not save the photos. Try again.",
      );
      setAnnouncement(
        "Some photos may already have uploaded. Tap Done to safely retry.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  function beginEdit(photo: PhotoLogSessionPhoto) {
    if (isSaving || photo.uploaded || photo.uploadUncertain) return;
    setEditingPhoto(photo);
  }

  function finishEdit(settings: PhotoCropSettings) {
    if (editingPhoto && !isSaving) {
      updatePhoto(editingPhoto.id, settings);
    }
    setEditingPhoto(null);
  }

  const editingPhotoCollection = editingPhoto
    ? photos.filter(
        (photo) =>
          photo.areaId === editingPhoto.areaId &&
          photo.digit === editingPhoto.digit,
      )
    : [];
  const editingPhotoNumber = editingPhoto
    ? editingPhotoCollection.findIndex((photo) => photo.id === editingPhoto.id) + 1
    : 0;

  return (
    <>
      {editingPhoto ? (
        <PhotoLogPhotoEditor
          photo={editingPhoto}
          photoNumber={editingPhotoNumber}
          photoCount={editingPhotoCollection.length}
          onClose={() => setEditingPhoto(null)}
          onSave={finishEdit}
        />
      ) : (
        <main className="min-h-screen bg-[#faf8f5] pb-[104px] sm:pb-[112px]">
          <div className="mx-auto w-full max-w-[1000px] px-5 pb-6 pt-[16px] sm:px-8 sm:pt-[24px] lg:px-12">
            <header className="flex items-center gap-[10px] sm:gap-[13px]">
              <Link
                aria-label="Close photo capture"
                className="flex size-[38px] shrink-0 items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[#625b56] transition hover:bg-[#f7f4f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:size-[42px]"
                href={
                  returnToProfile
                    ? `/doctor/patients/${patient.id}`
                    : "/doctor/home"
                }
              >
                <span aria-hidden="true" className="text-[20px] leading-none">
                  ×
                </span>
              </Link>
              <span className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-[#fde9e1] text-[11px] font-semibold text-[#d94b00] sm:size-[38px] sm:text-[12px]">
                {patient.initials}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-semibold leading-[1.25] text-[#211b17] sm:text-[14px]">
                  {patient.name}
                </p>
                <p className="mt-[2px] text-[10px] leading-[1.3] text-[#827a74] sm:text-[12px]">
                  {patient.hospitalNumber}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-[#fff0e8] px-[9px] py-[6px] text-[10px] font-semibold text-[#d94b00] sm:px-[12px] sm:text-[12px]">
                {photos.length} photo{photos.length === 1 ? "" : "s"} in session
              </span>
            </header>

            <section className="mx-auto mt-[14px] w-full max-w-[780px] rounded-[17px] border border-[#e5dfdb] bg-white p-[8px] sm:mt-[18px] sm:rounded-[20px] sm:p-[10px]">
              <div className="flex items-center gap-[7px]">
                <button
                  aria-label="Previous digit"
                  className="flex size-[37px] shrink-0 items-center justify-center rounded-[12px] bg-[#faf8f5] text-[#625b56] disabled:cursor-not-allowed disabled:opacity-40"
                  disabled={digit <= 1}
                  onClick={() => moveToDigit(digit - 1)}
                  type="button"
                >
                  <ClinicalIcon className="size-[17px]" name="back" />
                </button>
                <button
                  aria-label="Change digit and mode"
                  className="flex min-w-0 flex-1 items-center justify-center gap-[7px] rounded-[12px] px-2 py-[9px] text-center text-[14px] font-semibold text-[#211b17] hover:bg-[#faf8f5] sm:text-[16px]"
                  onClick={() => setShowChangeDialog(true)}
                  type="button"
                >
                  <span className="truncate">
                    {area.label} · Digit {digit}
                  </span>
                  <ClinicalIcon
                    className="size-[16px] shrink-0 rotate-90 text-[#d94b00]"
                    name="chevron"
                  />
                </button>
                <button
                  aria-label="Next digit"
                  className="flex size-[37px] shrink-0 items-center justify-center rounded-[12px] bg-[#faf8f5] text-[#625b56] disabled:cursor-not-allowed disabled:opacity-40"
                  disabled={digit >= 5}
                  onClick={() => moveToDigit(digit + 1)}
                  type="button"
                >
                  <ClinicalIcon className="size-[17px]" name="chevron" />
                </button>
              </div>
              <div
                aria-label="Imaging mode"
                className="mt-[6px] grid h-[38px] grid-cols-2 rounded-[12px] bg-[#faf8f5] p-[3px]"
                role="group"
              >
                {(["clinical", "dermoscope"] as const).map((option) => (
                  <button
                    aria-pressed={mode === option}
                    className={`rounded-[9px] text-[12px] font-semibold transition sm:text-[13px] ${
                      mode === option
                        ? "bg-[#d94b00] text-white"
                        : "text-[#625b56] hover:bg-white"
                    }`}
                    key={option}
                    onClick={() => updateLocation(area.id, digit, option)}
                    type="button"
                  >
                    {option === "clinical" ? "Clinical" : "Dermoscope"}
                  </button>
                ))}
              </div>
            </section>

            <section className="mx-auto mt-[10px] w-full max-w-[780px]">
              <div className="relative mx-auto aspect-[6/5] w-full max-w-[620px] overflow-hidden rounded-[18px] border border-[#d9d3cf] bg-[#a9bdc5] sm:aspect-[5/4] sm:rounded-[21px]">
                <video
                  aria-label={`${area.label} digit ${digit} live camera preview`}
                  autoPlay
                  className="absolute inset-0 size-full object-cover"
                  muted
                  onCanPlay={() => setCameraStatus("ready")}
                  onLoadedMetadata={() => setCameraStatus("ready")}
                  playsInline
                  ref={videoRef}
                />
                <div className="absolute left-[10px] top-[10px] flex items-center gap-[6px] rounded-full bg-[#211b17]/75 px-[9px] py-[6px] text-[10px] font-semibold text-white sm:left-[12px] sm:top-[12px] sm:text-[11px]">
                  <span className="size-[6px] rounded-full bg-[#f45b0a]" />
                  {area.label} {digit} <span className="text-white/60">·</span>{" "}
                  {mode === "clinical" ? "Clinical" : "Dermoscope"}
                </div>
                <button
                  aria-label={flashOn ? "Turn flash off" : "Turn flash on"}
                  aria-pressed={flashOn}
                  className={`absolute right-[10px] top-[10px] flex size-[34px] items-center justify-center rounded-full text-white transition sm:right-[12px] sm:top-[12px] sm:size-[38px] ${
                    flashOn ? "bg-[#f45b0a]" : "bg-[#211b17]/65 hover:bg-[#211b17]/80"
                  }`}
                  onClick={() => setFlashOn((enabled) => !enabled)}
                  type="button"
                >
                  <ClinicalIcon className="size-[17px]" name="flash" />
                </button>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-[27%] inset-y-[14%] rounded-[42%] border border-dashed border-white/80"
                />
                {cameraStatus === "loading" && (
                  <div
                    className="absolute inset-0 flex flex-col items-center justify-center gap-[10px] bg-[#211b17]/45 px-5 text-center text-white"
                    role="status"
                  >
                    <span className="size-[25px] animate-spin rounded-full border-[3px] border-white/35 border-t-white" />
                    <p className="text-[12px] font-medium">
                      Starting camera preview…
                    </p>
                  </div>
                )}
                {cameraStatus === "error" && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-[9px] bg-[#211b17]/75 px-6 text-center text-white">
                    <ClinicalIcon className="size-[25px]" name="camera" />
                    <p className="max-w-[360px] text-[12px] leading-[1.5]" role="alert">
                      {cameraError}
                    </p>
                    <button
                      className="rounded-[10px] bg-white px-[13px] py-[7px] text-[11px] font-semibold text-[#211b17] transition hover:bg-[#f4f0ed]"
                      onClick={() => setCameraAttempt((attempt) => attempt + 1)}
                      type="button"
                    >
                      Try camera again
                    </button>
                  </div>
                )}
                {cameraStatus === "ready" && (
                  <p className="absolute inset-x-0 bottom-[9px] text-center text-[10px] font-medium text-white drop-shadow sm:text-[11px]">
                    Fit the nail inside the outline
                  </p>
                )}
              </div>

              <div className="mx-auto mt-[10px] flex w-full max-w-[620px] items-center justify-between px-[8px] sm:mt-[13px]">
                <button
                  className="flex w-[70px] flex-col items-center gap-[4px] text-[10px] font-medium text-[#625b56] sm:w-[78px] sm:text-[11px]"
                  onClick={() => galleryInputRef.current?.click()}
                  type="button"
                >
                  <span className="flex size-[42px] items-center justify-center rounded-[13px] border border-[#e5dfdb] bg-white sm:size-[48px]">
                    <ClinicalIcon className="size-[19px]" name="photo" />
                  </span>
                  Gallery
                </button>
                <button
                  aria-label="Capture photo"
                  className="flex size-[66px] items-center justify-center rounded-full border-[3px] border-[#d94b00] bg-white p-[5px] transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:size-[74px]"
                  disabled={cameraStatus !== "ready" || isCapturing}
                  onClick={() => void capturePhoto()}
                  type="button"
                >
                  <span className="size-full rounded-full bg-[#d94b00]" />
                </button>
                <button
                  className="flex w-[70px] flex-col items-center gap-[4px] text-[10px] font-medium text-[#625b56] sm:w-[78px] sm:text-[11px]"
                  disabled={digit >= 5}
                  onClick={() => moveToDigit(digit + 1)}
                  type="button"
                >
                  <span className="flex size-[42px] items-center justify-center rounded-[13px] border border-[#e5dfdb] bg-white disabled:opacity-40 sm:size-[48px]">
                    <ClinicalIcon className="size-[19px]" name="arrow-right" />
                  </span>
                  Next digit
                </button>
              </div>

              <input
                accept="image/*"
                className="hidden"
                multiple
                onChange={handlePhotoFiles}
                ref={galleryInputRef}
                type="file"
              />
            </section>

            <section className="mx-auto mt-[13px] w-full max-w-[780px]">
              <div className="flex items-center justify-between gap-[10px]">
                <h2 className="text-[12px] font-semibold text-[#211b17] sm:text-[13px]">
                  Digit {digit} ·{" "}
                  {mode === "clinical" ? "Clinical" : "Dermoscope"}
                </h2>
                <div
                  aria-label="Filter photos"
                  className="flex items-center rounded-[10px] border border-[#e5dfdb] bg-white p-[2px]"
                  role="group"
                >
                  <button
                    aria-pressed={!showFilterAll}
                    className={`rounded-[8px] px-[8px] py-[5px] text-[10px] font-semibold sm:text-[11px] ${
                      !showFilterAll
                        ? "bg-[#211b17] text-white"
                        : "text-[#625b56]"
                    }`}
                    onClick={() => setShowFilterAll(false)}
                    type="button"
                  >
                    This digit · {currentDigitPhotos.length}
                  </button>
                  <button
                    aria-pressed={showFilterAll}
                    className={`rounded-[8px] px-[8px] py-[5px] text-[10px] font-semibold sm:text-[11px] ${
                      showFilterAll
                        ? "bg-[#211b17] text-white"
                        : "text-[#625b56]"
                    }`}
                    onClick={() => setShowFilterAll(true)}
                    type="button"
                  >
                    All · {photos.length}
                  </button>
                </div>
              </div>

              {visiblePhotos.length > 0 ? (
                <div
                  aria-label="Captured photos"
                  className="mt-[8px] flex gap-[8px] overflow-x-auto pb-[4px]"
                >
                  {visiblePhotos.map((photo) => (
                    <SessionPhotoThumbnail
                      index={photos.findIndex((entry) => entry.id === photo.id) + 1}
                      key={photo.id}
                      onRemove={() => {
                        if (
                          !isSaving &&
                          !photo.uploaded &&
                          !photo.uploadUncertain
                        ) {
                          setRemovingPhoto(photo);
                        }
                      }}
                      onView={() => beginEdit(photo)}
                      photo={photo}
                    />
                  ))}
                </div>
              ) : (
                <p className="mt-[9px] text-[11px] leading-[1.4] text-[#918982]">
                  No photos in this view yet. Use the camera button or Gallery
                  to add one.
                </p>
              )}
              {fileError && (
                <p className="mt-[8px] text-[12px] text-[#b42318]" role="alert">
                  {fileError}
                </p>
              )}
              {announcement && (
                <p
                  aria-live="polite"
                  className="mt-[7px] text-[10px] text-[#716a65]"
                  role="status"
                >
                  {announcement}
                </p>
              )}
            </section>

            <p className="mx-auto mt-[13px] max-w-[780px] text-center text-[10px] leading-[1.45] text-[#918982]">
              Photos remain in this browser session until you save them to the
              patient record.
            </p>
          </div>

          <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-[#e5dfdb] bg-[#faf8f5]/95 px-5 py-[11px] backdrop-blur sm:px-8 sm:py-[14px]">
            <div className="mx-auto w-full max-w-[780px]">
              <button
                className="flex h-[48px] w-full items-center justify-center gap-[7px] rounded-[14px] bg-[#d94b00] text-[13px] font-semibold text-white shadow-[0_7px_15px_rgba(181,66,0,0.15)] transition hover:bg-[#c94300] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:h-[54px] sm:text-[14px]"
                disabled={
                  pendingPhotoCount === 0 ||
                  isSaving
                }
                onClick={() => void savePreviewSession()}
                type="button"
              >
                <ClinicalIcon className="size-[16px]" name="check" />
                {isSaving
                  ? `Saving photo ${uploadProgress} of ${pendingPhotoCount}…`
                  : `Done · Save ${pendingPhotoCount} photo${pendingPhotoCount === 1 ? "" : "s"}`}
              </button>
            </div>
          </footer>
        </main>
      )}

      {showChangeDialog && (
        <ChangeDigitDialog
          area={area}
          digit={digit}
          mode={mode}
          onClose={() => setShowChangeDialog(false)}
          onSwitch={updateLocation}
          photos={photos}
        />
      )}

      {removingPhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-5 py-6">
          <section
            aria-labelledby="remove-photo-title"
            aria-modal="true"
            className="w-full max-w-[420px] rounded-[22px] bg-white p-[19px] text-[#211b17] shadow-2xl sm:p-[22px]"
            role="dialog"
          >
            <span className="flex size-[40px] items-center justify-center rounded-[12px] bg-[#fde5e3] text-[#b42318]">
              <ClinicalIcon className="size-[18px]" name="trash" />
            </span>
            <h2
              className="mt-[12px] text-[17px] font-semibold sm:text-[18px]"
              id="remove-photo-title"
            >
              Remove this photo?
            </h2>
            <p className="mt-[6px] text-[12px] leading-[1.5] text-[#716a65] sm:text-[13px]">
              {getPhotoLogArea(removingPhoto.areaId)?.label} · Digit{" "}
              {removingPhoto.digit} ·{" "}
              {removingPhoto.mode === "clinical" ? "Clinical" : "Dermoscope"}.
              It hasn&apos;t been saved yet, so it can&apos;t be recovered.
            </p>
            <div className="mt-[16px] grid grid-cols-2 gap-[9px]">
              <button
                className="h-[43px] rounded-[13px] border border-[#e5dfdb] bg-[#faf8f5] text-[13px] font-semibold hover:bg-[#f4f0ed]"
                onClick={() => setRemovingPhoto(null)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="h-[43px] rounded-[13px] bg-[#b42318] text-[13px] font-semibold text-white hover:bg-[#981b13]"
                onClick={() => {
                  removePhoto(removingPhoto.id);
                  setRemovingPhoto(null);
                }}
                type="button"
              >
                Remove
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
