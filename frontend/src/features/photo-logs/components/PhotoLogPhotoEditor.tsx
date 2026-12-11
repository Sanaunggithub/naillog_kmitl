"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  ClinicalIcon,
  type ClinicalIconName,
} from "@/features/clinical-home/components/ClinicalIcon";
import {
  type PhotoCropSettings,
  type PhotoCropRatio,
  type PhotoLogSessionPhoto,
  type PhotoRotation,
} from "@/features/photo-logs/components/PhotoLogSessionProvider";
import { getPhotoLogArea } from "@/features/photo-logs/data/photo-log-creation";

const CROP_RATIOS: {
  id: PhotoCropRatio;
  label: string;
  aspect: number | null;
}[] = [
  { id: "free", label: "Free", aspect: null },
  { id: "square", label: "Square", aspect: 1 },
  { id: "3:4", label: "3:4", aspect: 3 / 4 },
  { id: "4:3", label: "4:3", aspect: 4 / 3 },
];

const MIN_CROP_SIZE = 40;
const MIN_CROP_FRACTION = 0.15;
const CROP_BOUNDS_EPSILON = 0.000001;

type CropRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type PixelRect = CropRect;
type CropHandle = "move" | "nw" | "ne" | "sw" | "se";
type OrientedImage = {
  src: string;
  width: number;
  height: number;
};
type CropGesture = {
  handle: CropHandle;
  pointerId: number;
  startX: number;
  startY: number;
  stageWidth: number;
  stageHeight: number;
  imageBounds: PixelRect;
  initialRect: PixelRect;
  aspect: number | null;
};

function normalizeRotation(value: number): PhotoRotation {
  const rotation = ((value % 360) + 360) % 360;
  if (rotation === 90) return 90;
  if (rotation === 180) return 180;
  if (rotation === 270) return 270;
  return 0;
}

function isValidCrop(crop: NonNullable<PhotoCropSettings["crop"]>) {
  return (
    Number.isFinite(crop.x) &&
    Number.isFinite(crop.y) &&
    Number.isFinite(crop.width) &&
    Number.isFinite(crop.height) &&
    crop.x >= 0 &&
    crop.y >= 0 &&
    crop.width >= MIN_CROP_FRACTION &&
    crop.height >= MIN_CROP_FRACTION &&
    crop.x + crop.width <= 1 &&
    crop.y + crop.height <= 1
  );
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function getContainedImageBounds(
  stageWidth: number,
  stageHeight: number,
  imageWidth: number,
  imageHeight: number,
): PixelRect {
  const scale = Math.min(stageWidth / imageWidth, stageHeight / imageHeight);
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  return {
    x: (stageWidth - width) / 2,
    y: (stageHeight - height) / 2,
    width,
    height,
  };
}

function getCropRect(
  aspect: number | null,
  imageBounds: PixelRect,
  stageWidth: number,
  stageHeight: number,
): CropRect {
  const width =
    aspect === null
      ? imageBounds.width
      : Math.min(imageBounds.width, imageBounds.height * aspect);
  const height = aspect === null ? imageBounds.height : width / aspect;
  return {
    x: (imageBounds.x + (imageBounds.width - width) / 2) / stageWidth,
    y: (imageBounds.y + (imageBounds.height - height) / 2) / stageHeight,
    width: width / stageWidth,
    height: height / stageHeight,
  };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not create an image from the crop."));
      },
      type,
      quality,
    );
  });
}

export default function PhotoLogPhotoEditor({
  photo,
  photoNumber,
  photoCount,
  onClose,
  onSave,
}: {
  photo: PhotoLogSessionPhoto;
  photoNumber: number;
  photoCount: number;
  onClose: () => void;
  onSave: (settings: PhotoCropSettings) => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const previewImageRef = useRef<HTMLImageElement>(null);
  const gestureRef = useRef<CropGesture | null>(null);
  const restoredInitialCrop = useRef(false);
  const [cropRatio, setCropRatio] = useState(photo.cropSettings.aspectRatio);
  const [rotation, setRotation] = useState<PhotoRotation>(
    photo.cropSettings.rotation,
  );
  const [activeTool, setActiveTool] = useState<"crop" | "rotate">("crop");
  const [orientedImage, setOrientedImage] = useState<OrientedImage | null>(null);
  const [cropRect, setCropRect] = useState<CropRect>({
    x: 0.04,
    y: 0.04,
    width: 0.92,
    height: 0.92,
  });
  const [cropTouched, setCropTouched] = useState(false);
  const [cropError, setCropError] = useState("");
  const [confirmApply, setConfirmApply] = useState(false);
  const hasChanges = cropTouched;
  const hasSavedChanges =
    photo.cropSettings.crop !== null ||
    photo.cropSettings.aspectRatio !== "free" ||
    photo.cropSettings.rotation !== 0;
  const selectedAspect =
    CROP_RATIOS.find((option) => option.id === cropRatio)?.aspect ?? null;

  useEffect(() => {
    let cancelled = false;
    let generatedUrl: string | null = null;
    setOrientedImage(null);
    setCropError("");

    async function prepareImage() {
      const sourceImage = new Image();
      await new Promise<void>((resolve, reject) => {
        sourceImage.onload = () => resolve();
        sourceImage.onerror = () =>
          reject(new Error("Could not load this photo for cropping."));
        sourceImage.style.imageOrientation = "from-image";
        sourceImage.src = photo.src;
      });

      if (cancelled) return;

      const normalizedRotation = ((rotation % 360) + 360) % 360;
      if (normalizedRotation === 0) {
        setOrientedImage({
          src: photo.src,
          width: sourceImage.naturalWidth,
          height: sourceImage.naturalHeight,
        });
        return;
      }

      const isQuarterTurn =
        normalizedRotation === 90 || normalizedRotation === 270;
      const canvas = document.createElement("canvas");
      canvas.width = isQuarterTurn
        ? sourceImage.naturalHeight
        : sourceImage.naturalWidth;
      canvas.height = isQuarterTurn
        ? sourceImage.naturalWidth
        : sourceImage.naturalHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not prepare the rotated photo.");

      context.translate(canvas.width / 2, canvas.height / 2);
      context.rotate((normalizedRotation * Math.PI) / 180);
      context.drawImage(
        sourceImage,
        -sourceImage.naturalWidth / 2,
        -sourceImage.naturalHeight / 2,
      );

      const blob = await canvasToBlob(canvas, "image/png");
      if (cancelled) return;
      generatedUrl = URL.createObjectURL(blob);
      setOrientedImage({
        src: generatedUrl,
        width: canvas.width,
        height: canvas.height,
      });
    }

    void prepareImage().catch((error: unknown) => {
      if (cancelled) return;
      setCropError(
        error instanceof Error
          ? error.message
          : "Could not prepare this photo for cropping.",
      );
    });

    return () => {
      cancelled = true;
      if (generatedUrl) URL.revokeObjectURL(generatedUrl);
    };
  }, [photo.src, rotation]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !orientedImage) return;

    const { width, height } = stage.getBoundingClientRect();
    const imageBounds = getContainedImageBounds(
      width,
      height,
      orientedImage.width,
      orientedImage.height,
    );
    const savedCrop = photo.cropSettings.crop;
    if (!restoredInitialCrop.current && savedCrop) {
      setCropRect({
        x: (imageBounds.x + savedCrop.x * imageBounds.width) / width,
        y: (imageBounds.y + savedCrop.y * imageBounds.height) / height,
        width: (savedCrop.width * imageBounds.width) / width,
        height: (savedCrop.height * imageBounds.height) / height,
      });
    } else {
      setCropRect(getCropRect(selectedAspect, imageBounds, width, height));
    }
    restoredInitialCrop.current = true;
    gestureRef.current = null;
  }, [orientedImage, selectedAspect]);

  const tools: {
    label: string;
    action: () => void;
    icon: ClinicalIconName;
  }[] = [
    {
      label: "Rotate left",
      action: () => {
        setOrientedImage(null);
        setRotation((value) => normalizeRotation(value - 90));
        setCropTouched(true);
      },
      icon: "rotate-left",
    },
    {
      label: "Rotate right",
      action: () => {
        setOrientedImage(null);
        setRotation((value) => normalizeRotation(value + 90));
        setCropTouched(true);
      },
      icon: "rotate-right",
    },
    {
      label: "Crop",
      action: () => setActiveTool("crop"),
      icon: "crop",
    },
    {
      label: "Reset",
      action: () => {
        setOrientedImage(null);
        setCropRatio("free");
        setRotation(0);
        setCropTouched(true);
      },
      icon: "reset",
    },
  ];

  function startCropGesture(
    event: ReactPointerEvent<HTMLElement>,
    handle: CropHandle,
  ) {
    const stage = stageRef.current;
    if (!stage || !orientedImage || event.button !== 0) return;

    event.preventDefault();
    event.stopPropagation();
    const stageBounds = stage.getBoundingClientRect();
    const imageBounds = getContainedImageBounds(
      stageBounds.width,
      stageBounds.height,
      orientedImage.width,
      orientedImage.height,
    );
    gestureRef.current = {
      handle,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      stageWidth: stageBounds.width,
      stageHeight: stageBounds.height,
      imageBounds,
      initialRect: {
        x: cropRect.x * stageBounds.width,
        y: cropRect.y * stageBounds.height,
        width: cropRect.width * stageBounds.width,
        height: cropRect.height * stageBounds.height,
      },
      aspect: selectedAspect,
    };
    stage.setPointerCapture(event.pointerId);
  }

  function moveCropGesture(event: ReactPointerEvent<HTMLDivElement>) {
    const gesture = gestureRef.current;
    if (!gesture || event.pointerId !== gesture.pointerId) return;

    event.preventDefault();
    const deltaX = event.clientX - gesture.startX;
    const deltaY = event.clientY - gesture.startY;
    const { imageBounds, initialRect } = gesture;
    let nextRect: PixelRect;

    if (gesture.handle === "move") {
      nextRect = {
        ...initialRect,
        x: clamp(
          initialRect.x + deltaX,
          imageBounds.x,
          imageBounds.x + imageBounds.width - initialRect.width,
        ),
        y: clamp(
          initialRect.y + deltaY,
          imageBounds.y,
          imageBounds.y + imageBounds.height - initialRect.height,
        ),
      };
    } else {
      const fromWest = gesture.handle.endsWith("w");
      const fromNorth = gesture.handle.startsWith("n");
      const anchorX = fromWest
        ? initialRect.x + initialRect.width
        : initialRect.x;
      const anchorY = fromNorth
        ? initialRect.y + initialRect.height
        : initialRect.y;
      const initialMovingX = fromWest
        ? initialRect.x
        : initialRect.x + initialRect.width;
      const initialMovingY = fromNorth
        ? initialRect.y
        : initialRect.y + initialRect.height;
      const maxWidth = fromWest
        ? anchorX - imageBounds.x
        : imageBounds.x + imageBounds.width - anchorX;
      const maxHeight = fromNorth
        ? anchorY - imageBounds.y
        : imageBounds.y + imageBounds.height - anchorY;

      if (gesture.aspect === null) {
        const minWidth = Math.min(MIN_CROP_SIZE, maxWidth);
        const minHeight = Math.min(MIN_CROP_SIZE, maxHeight);
        const movingX = clamp(
          initialMovingX + deltaX,
          fromWest ? imageBounds.x : anchorX + minWidth,
          fromWest ? anchorX - minWidth : imageBounds.x + imageBounds.width,
        );
        const movingY = clamp(
          initialMovingY + deltaY,
          fromNorth ? imageBounds.y : anchorY + minHeight,
          fromNorth ? anchorY - minHeight : imageBounds.y + imageBounds.height,
        );
        nextRect = {
          x: fromWest ? movingX : anchorX,
          y: fromNorth ? movingY : anchorY,
          width: Math.abs(anchorX - movingX),
          height: Math.abs(anchorY - movingY),
        };
      } else {
        const maxRatioWidth = Math.min(maxWidth, maxHeight * gesture.aspect);
        const minRatioWidth = Math.min(
          maxRatioWidth,
          MIN_CROP_SIZE * Math.max(1, gesture.aspect),
        );
        const widthFromX = Math.abs(initialMovingX + deltaX - anchorX);
        const heightFromY = Math.abs(initialMovingY + deltaY - anchorY);
        const width = clamp(
          Math.max(widthFromX, heightFromY * gesture.aspect),
          minRatioWidth,
          maxRatioWidth,
        );
        const height = width / gesture.aspect;
        nextRect = {
          x: fromWest ? anchorX - width : anchorX,
          y: fromNorth ? anchorY - height : anchorY,
          width,
          height,
        };
      }
    }

    setCropRect({
      x: nextRect.x / gesture.stageWidth,
      y: nextRect.y / gesture.stageHeight,
      width: nextRect.width / gesture.stageWidth,
      height: nextRect.height / gesture.stageHeight,
    });
    setCropTouched(true);
  }

  function finishCropGesture(event: ReactPointerEvent<HTMLDivElement>) {
    const stage = stageRef.current;
    if (
      gestureRef.current?.pointerId === event.pointerId &&
      stage?.hasPointerCapture(event.pointerId)
    ) {
      stage.releasePointerCapture(event.pointerId);
    }
    if (gestureRef.current?.pointerId === event.pointerId) {
      gestureRef.current = null;
    }
  }

  function discardEdits() {
    setCropRatio(photo.cropSettings.aspectRatio);
    setRotation(photo.cropSettings.rotation);
    onClose();
  }

  function applyEdits() {
    const stage = stageRef.current;
    const image = previewImageRef.current;
    if (!stage || !image || !orientedImage) {
      setCropError("Wait for the photo to finish loading before applying the crop.");
      return;
    }

    setCropError("");
    const stageBounds = stage.getBoundingClientRect();
    const imageBounds = getContainedImageBounds(
      stageBounds.width,
      stageBounds.height,
      orientedImage.width,
      orientedImage.height,
    );
    const frame = {
      x: cropRect.x * stageBounds.width,
      y: cropRect.y * stageBounds.height,
      width: cropRect.width * stageBounds.width,
      height: cropRect.height * stageBounds.height,
    };
    const x = clamp(
      (frame.x - imageBounds.x) / imageBounds.width,
      0,
      1,
    );
    const y = clamp(
      (frame.y - imageBounds.y) / imageBounds.height,
      0,
      1,
    );
    const width = clamp(frame.width / imageBounds.width, 0, 1 - x);
    const height = clamp(frame.height / imageBounds.height, 0, 1 - y);
    const isFullFrame =
      x <= CROP_BOUNDS_EPSILON &&
      y <= CROP_BOUNDS_EPSILON &&
      width >= 1 - CROP_BOUNDS_EPSILON &&
      height >= 1 - CROP_BOUNDS_EPSILON;
    const crop =
      isFullFrame && cropRatio === "free"
        ? null
        : { x, y, width, height };

    if (crop && !isValidCrop(crop)) {
      setCropError(
        "The crop must stay inside the photo and be at least 15% wide and high.",
      );
      return;
    }

    try {
      onSave({
        version: 1,
        rotation,
        crop,
        aspectRatio: cropRatio,
      });
      setConfirmApply(false);
    } catch (error) {
      setCropError(
        error instanceof Error
          ? error.message
          : "Could not apply the crop. Please try again.",
      );
    }
  }

  const handlePositions: {
    id: Exclude<CropHandle, "move">;
    className: string;
    label: string;
  }[] = [
    {
      id: "nw",
      className: "left-0 top-0 -translate-x-1/2 -translate-y-1/2",
      label: "top left",
    },
    {
      id: "ne",
      className: "right-0 top-0 translate-x-1/2 -translate-y-1/2",
      label: "top right",
    },
    {
      id: "sw",
      className: "bottom-0 left-0 -translate-x-1/2 translate-y-1/2",
      label: "bottom left",
    },
    {
      id: "se",
      className: "bottom-0 right-0 translate-x-1/2 translate-y-1/2",
      label: "bottom right",
    },
  ];

  return (
    <main className="fixed inset-0 z-40 min-h-screen overflow-y-auto bg-[#171411] px-5 pb-6 pt-5 text-white sm:px-8 sm:pt-7">
      <div className="mx-auto flex min-h-full w-full max-w-[960px] flex-col">
        <header className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-[11px]">
            <button
              aria-label="Close photo editor"
              className="flex size-[40px] shrink-0 items-center justify-center rounded-full bg-[#2b2724] text-white transition hover:bg-[#3b3531] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f45b0a]"
              onClick={onClose}
              type="button"
            >
              <ClinicalIcon className="size-[19px]" name="back" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-[15px] font-semibold sm:text-[17px]">
                {getPhotoLogArea(photo.areaId)?.label} · Digit {photo.digit} ·{" "}
                {photo.mode === "clinical" ? "Clinical" : "Dermoscope"}
              </h1>
              <p className="mt-[3px] text-[12px] text-white/60 sm:text-[13px]">
                Photo {photoNumber} of {photoCount} · {photo.origin} · Not saved
                yet
              </p>
            </div>
          </div>
          {(hasChanges || hasSavedChanges) && (
            <span className="shrink-0 pt-2 text-[12px] font-semibold text-[#f45b0a] sm:text-[13px]">
              Edited
            </span>
          )}
        </header>

        <section
          aria-label="Photo crop preview"
          className="my-auto flex min-h-[300px] flex-1 items-center justify-center py-5 sm:min-h-[380px] sm:py-7"
        >
          <div
            className="relative flex aspect-[4/3] max-h-[56vh] w-full max-w-[680px] touch-none items-center justify-center overflow-hidden bg-[#4e585b]"
            onLostPointerCapture={() => {
              gestureRef.current = null;
            }}
            onPointerCancel={finishCropGesture}
            onPointerMove={moveCropGesture}
            onPointerUp={finishCropGesture}
            ref={stageRef}
          >
            <img
              alt={`Photo ${photoNumber} being edited`}
              className="absolute inset-0 size-full select-none object-contain"
              draggable={false}
              ref={previewImageRef}
              src={orientedImage?.src ?? photo.src}
              style={{ imageOrientation: "from-image" }}
            />
            {orientedImage && (
              <div
                aria-label="Crop frame. Drag inside to move it; use a corner handle to resize."
                className="absolute border-2 border-white/95 shadow-[0_0_0_9999px_rgba(0,0,0,0.42)]"
                role="group"
                style={{
                  left: `${cropRect.x * 100}%`,
                  top: `${cropRect.y * 100}%`,
                  width: `${cropRect.width * 100}%`,
                  height: `${cropRect.height * 100}%`,
                }}
                onPointerDown={(event) => startCropGesture(event, "move")}
              >
                <span className="pointer-events-none absolute inset-y-0 left-1/3 border-l border-white/45" />
                <span className="pointer-events-none absolute inset-y-0 left-2/3 border-l border-white/45" />
                <span className="pointer-events-none absolute inset-x-0 top-1/3 border-t border-white/45" />
                <span className="pointer-events-none absolute inset-x-0 top-2/3 border-t border-white/45" />
                {handlePositions.map((handle) => (
                  <button
                    aria-label={`Resize crop from ${handle.label}`}
                    className={`absolute z-10 size-[26px] rounded-full border-[3px] border-[#f45b0a] bg-white shadow-md ${handle.className}`}
                    key={handle.id}
                    onPointerDown={(event) =>
                      startCropGesture(event, handle.id)
                    }
                    type="button"
                  />
                ))}
              </div>
            )}
            {!orientedImage && (
              <div
                className="absolute inset-0 flex items-center justify-center bg-[#171411]/70 px-5 text-center text-[12px] text-white"
                role={cropError ? "alert" : "status"}
              >
                {cropError || "Preparing photo…"}
              </div>
            )}
          </div>
        </section>

        <div className="mx-auto w-full max-w-[680px]">
          <p className="mb-[10px] text-center text-[11px] leading-[1.4] text-white/65 sm:text-[12px]">
            Drag inside the frame to move it. Drag a corner to resize; Free lets
            you adjust width and height independently.
          </p>
          <div
            aria-label="Crop ratio"
            className="flex justify-center gap-[7px] sm:gap-[10px]"
            role="group"
          >
            {CROP_RATIOS.map((option) => (
              <button
                aria-pressed={cropRatio === option.id}
                className={`h-[37px] rounded-full px-[13px] text-[12px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f45b0a] sm:h-[41px] sm:px-[16px] sm:text-[13px] ${
                  cropRatio === option.id
                    ? "bg-white text-[#211b17]"
                    : "bg-[#2b2724] text-white/75 hover:bg-[#3b3531]"
                }`}
                key={option.id}
                onClick={() => {
                  setCropRatio(option.id);
                  setCropTouched(true);
                  setActiveTool("crop");
                }}
                type="button"
              >
                {option.label}
              </button>
            ))}
          </div>

          {cropError && (
            <p className="mt-[10px] text-center text-[12px] text-[#ffb4a8]" role="alert">
              {cropError}
            </p>
          )}

          <div className="mt-[16px] grid grid-cols-4 gap-[9px] sm:mt-[20px] sm:gap-[14px]">
            {tools.map((tool) => (
              <button
                aria-pressed={
                  tool.label === "Crop" ? activeTool === "crop" : undefined
                }
                className="flex flex-col items-center gap-[5px] text-[11px] text-white/75 sm:text-[12px]"
                key={tool.label}
                onClick={() => {
                  if (tool.label.startsWith("Rotate")) {
                    setActiveTool("rotate");
                  } else if (tool.label === "Reset") {
                    setActiveTool("crop");
                  }
                  tool.action();
                }}
                type="button"
              >
                <span
                  className={`flex size-[42px] items-center justify-center rounded-[13px] transition sm:size-[48px] ${
                    tool.label === "Crop" && activeTool === "crop"
                      ? "bg-[#f45b0a] text-white"
                      : "bg-[#2b2724] text-white/80 hover:bg-[#3b3531]"
                  }`}
                >
                  <ClinicalIcon className="size-[20px]" name={tool.icon} />
                </span>
                {tool.label}
              </button>
            ))}
          </div>

          <div className="mt-[19px] grid grid-cols-2 gap-[10px] sm:mt-[24px] sm:gap-[14px]">
            <button
              className="h-[50px] rounded-[15px] bg-[#2b2724] text-[14px] font-semibold text-white transition hover:bg-[#3b3531] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f45b0a] sm:h-[56px] sm:text-[15px]"
              onClick={discardEdits}
              type="button"
            >
              Discard
            </button>
            <button
              className="h-[50px] rounded-[15px] bg-[#f45b0a] text-[14px] font-semibold text-white transition hover:bg-[#e95100] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f45b0a] sm:h-[56px] sm:text-[15px]"
              disabled={!orientedImage}
              onClick={() => setConfirmApply(true)}
              type="button"
            >
              Apply
            </button>
          </div>
        </div>
      </div>

      {confirmApply && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-5 py-6">
          <section
            aria-labelledby="apply-edits-title"
            aria-modal="true"
            className="w-full max-w-[440px] rounded-[22px] bg-white p-[20px] text-[#211b17] shadow-2xl sm:p-[24px]"
            role="dialog"
          >
            <h2
              className="text-[18px] font-semibold leading-[1.3] sm:text-[19px]"
              id="apply-edits-title"
            >
              Apply your edits?
            </h2>
            <p className="mt-[7px] text-[13px] leading-[1.5] text-[#716a65] sm:text-[14px]">
              The photo stays unchanged; crop and rotation are saved as display
              settings.
            </p>
            {cropError && (
              <p className="mt-[8px] text-[12px] text-[#b42318]" role="alert">
                {cropError}
              </p>
            )}
            <div className="mt-[17px] grid grid-cols-2 gap-[9px]">
              <button
                className="h-[44px] rounded-[13px] border border-[#e5dfdb] bg-[#faf8f5] text-[13px] font-semibold transition hover:bg-[#f4f0ed]"
                onClick={discardEdits}
                type="button"
              >
                Discard
              </button>
              <button
                className="h-[44px] rounded-[13px] bg-[#f45b0a] text-[13px] font-semibold text-white transition hover:bg-[#e95100] disabled:cursor-not-allowed disabled:opacity-50"
                onClick={applyEdits}
                type="button"
              >
                Apply
              </button>
            </div>
            <button
              className="mt-[9px] h-[38px] w-full rounded-[11px] text-[13px] font-semibold text-[#716a65] transition hover:bg-[#faf8f5]"
              onClick={() => setConfirmApply(false)}
              type="button"
            >
              Keep editing
            </button>
          </section>
        </div>
      )}
    </main>
  );
}
