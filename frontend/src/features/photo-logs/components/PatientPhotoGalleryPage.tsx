"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import type { ClinicalPatient } from "@/features/patients/data/clinical-patients";
import {
  getPhotoLogArea,
  getPhotoLogDigitName,
  PHOTO_LOG_AREAS,
  type PhotoLogAreaId,
  type PhotoLogMode,
} from "@/features/photo-logs/data/photo-log-creation";
import type {
  PatientPhotoGalleryPhoto,
  PatientPhotoGalleryLog,
} from "@/features/photo-logs/data/patient-photo-gallery";

type PaneId = "A" | "B";
type GalleryLayout = "single" | "split";
type SplitArrangement = "stacked" | "side-by-side";
type PhotoTransform = { scale: number; x: number; y: number };
type Point = { x: number; y: number };

const FIT_TO_SCREEN: PhotoTransform = { scale: 1, x: 0, y: 0 };

function getCenter(points: Point[]): Point {
  return {
    x: points.reduce((total, point) => total + point.x, 0) / points.length,
    y: points.reduce((total, point) => total + point.y, 0) / points.length,
  };
}

function getDistance(first: Point, second: Point): number {
  return Math.hypot(second.x - first.x, second.y - first.y);
}

function PhotoPane({
  photo,
  paneId,
  selected,
  areaLabel,
  digitName,
  transform,
  showHide,
  showNavigation,
  number,
  onSelect,
  onHide,
  onPrevious,
  onNext,
  onTransformChange,
  onRefreshPhoto,
}: {
  photo: PatientPhotoGalleryPhoto | null;
  paneId: PaneId;
  selected: boolean;
  areaLabel: string;
  digitName: string;
  transform: PhotoTransform;
  showHide?: boolean;
  showNavigation?: boolean;
  number?: number;
  onSelect: () => void;
  onHide?: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
  onTransformChange: (next: PhotoTransform) => void;
  onRefreshPhoto: (
    photoId: string,
  ) => Promise<PatientPhotoGalleryPhoto | null>;
}) {
  const pointers = useRef(new Map<number, Point>());
  const transformRef = useRef(transform);
  const gesture = useRef<
    | {
        kind: "pan";
        startPoint: Point;
        startTransform: PhotoTransform;
      }
    | {
        kind: "pinch";
        startCenter: Point;
        startDistance: number;
        startTransform: PhotoTransform;
      }
    | null
  >(null);
  const autoRefreshed = useRef(false);
  const [unavailable, setUnavailable] = useState(false);
  const [imageAttempt, setImageAttempt] = useState(0);

  transformRef.current = transform;

  function beginGesture() {
    const active = [...pointers.current.values()];
    if (active.length >= 2) {
      gesture.current = {
        kind: "pinch",
        startCenter: getCenter(active.slice(0, 2)),
        startDistance: Math.max(1, getDistance(active[0], active[1])),
        startTransform: transformRef.current,
      };
    } else if (active.length === 1) {
      gesture.current = {
        kind: "pan",
        startPoint: active[0],
        startTransform: transformRef.current,
      };
    }
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    onSelect();
    beginGesture();
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    const active = [...pointers.current.values()];
    const currentGesture = gesture.current;
    if (!currentGesture) return;

    if (currentGesture.kind === "pinch" && active.length >= 2) {
      const center = getCenter(active.slice(0, 2));
      const scale = Math.min(
        5,
        Math.max(
          1,
          currentGesture.startTransform.scale *
            (getDistance(active[0], active[1]) /
              currentGesture.startDistance),
        ),
      );
      onTransformChange({
        scale,
        x:
          currentGesture.startTransform.x +
          center.x -
          currentGesture.startCenter.x,
        y:
          currentGesture.startTransform.y +
          center.y -
          currentGesture.startCenter.y,
      });
      return;
    }

    if (currentGesture.kind === "pan" && active.length === 1) {
      const point = active[0];
      onTransformChange({
        ...currentGesture.startTransform,
        x:
          currentGesture.startTransform.x +
          point.x -
          currentGesture.startPoint.x,
        y:
          currentGesture.startTransform.y +
          point.y -
          currentGesture.startPoint.y,
      });
    }
  }

  function handlePointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
    beginGesture();
  }

  function handleWheel(event: ReactWheelEvent<HTMLDivElement>) {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    onSelect();
    const current = transformRef.current;
    onTransformChange({
      ...current,
      scale: Math.min(
        5,
        Math.max(1, current.scale * (event.deltaY < 0 ? 1.12 : 0.88)),
      ),
    });
  }

  async function retryImage() {
    if (!photo) return;
    autoRefreshed.current = true;
    setUnavailable(false);
    try {
      const refreshed = await onRefreshPhoto(photo.id);
      if (!refreshed) {
        setUnavailable(true);
        return;
      }
      setImageAttempt((current) => current + 1);
    } catch {
      setUnavailable(true);
    }
  }

  async function handleImageError() {
    if (autoRefreshed.current) {
      setUnavailable(true);
      return;
    }
    autoRefreshed.current = true;
    try {
      const refreshed = photo ? await onRefreshPhoto(photo.id) : null;
      if (!refreshed) {
        setUnavailable(true);
        return;
      }
      setImageAttempt((current) => current + 1);
    } catch {
      setUnavailable(true);
    }
  }

  const selectedStyle = selected
    ? "ring-4 ring-[#f45b0a] ring-inset"
    : "ring-1 ring-[#e5dfdb] ring-inset";

  if (!photo) {
    return (
      <div
        aria-label={`Photo pane ${paneId}`}
        className={`relative flex aspect-[4/3] min-w-0 flex-col items-center justify-center overflow-hidden rounded-[22px] bg-white px-5 text-center sm:rounded-[26px] ${selectedStyle}`}
        onClick={onSelect}
        role="group"
      >
        <button
          aria-pressed={selected}
          className="absolute left-[12px] top-[12px] rounded-full bg-[#211b17]/75 px-[11px] py-[6px] text-[12px] font-semibold text-white"
          onClick={(event) => {
            event.stopPropagation();
            onSelect();
          }}
          type="button"
        >
          Pane {paneId}{selected ? " · Selected" : ""}
        </button>
        <p className="text-[15px] font-semibold text-[#625b56]">
          No photo selected
        </p>
        {paneId === "B" && (
          <p className="mt-1 text-[13px] text-[#827a74]">
            Select a photo for B
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      aria-label={`Photo pane ${paneId}`}
      className={`relative aspect-[4/3] min-w-0 overflow-hidden rounded-[22px] bg-[#a8bdc4] sm:rounded-[26px] ${selectedStyle}`}
      role="group"
    >
      <div
        aria-label={`View and pan photo in pane ${paneId}`}
        className="absolute inset-0 touch-none overflow-hidden"
        onClick={onSelect}
        onPointerCancel={handlePointerEnd}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onWheel={handleWheel}
        role="presentation"
      >
        {unavailable ? (
          <div className="flex size-full flex-col items-center justify-center gap-2 bg-white text-center">
            <p className="text-[14px] font-semibold text-[#625b56]">
              Photo unavailable
            </p>
            <button
              className="rounded-full border border-[#e5dfdb] bg-white px-4 py-2 text-[12px] font-semibold text-[#625b56]"
              onClick={(event) => {
                event.stopPropagation();
                void retryImage();
              }}
              type="button"
            >
              Retry
            </button>
          </div>
        ) : (
          <img
            alt={`${photo.mode} nail photo for ${areaLabel}, ${digitName}, ${photo.dateLabel}`}
            className="size-full select-none object-contain"
            draggable={false}
            key={`${photo.id}:${imageAttempt}`}
            onError={() => void handleImageError()}
            src={photo.displayUrl}
            style={{
              transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
              transformOrigin: "center",
            }}
          />
        )}
      </div>

      {!showNavigation && (
        <button
          aria-pressed={selected}
          className="absolute left-[10px] top-[10px] z-20 rounded-full bg-[#211b17]/75 px-[9px] py-[5px] text-[11px] font-semibold text-white"
          onClick={onSelect}
          type="button"
        >
          Pane {paneId}{selected ? " · Selected" : ""}
        </button>
      )}
      {showNavigation && onPrevious && onNext && (
        <>
          <button
            aria-label="Previous photo"
            className="absolute left-[12px] top-1/2 z-20 flex size-[46px] -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#211b17] transition hover:bg-white"
            onClick={onPrevious}
            type="button"
          >
            <ClinicalIcon className="size-[21px] rotate-180" name="chevron" />
          </button>
          <button
            aria-label="Next photo"
            className="absolute right-[12px] top-1/2 z-20 flex size-[46px] -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#211b17] transition hover:bg-white"
            onClick={onNext}
            type="button"
          >
            <ClinicalIcon className="size-[21px]" name="chevron" />
          </button>
          <span className="absolute right-[62px] top-[13px] z-10 rounded-full bg-[#211b17]/70 px-[12px] py-[7px] text-[12px] font-semibold text-white">
            {number}
          </span>
        </>
      )}
      {showHide && onHide && (
        <button
          aria-label="Hide photo from this view"
          className="absolute left-[12px] top-[12px] z-20 flex size-[38px] items-center justify-center rounded-full bg-[#211b17]/65 text-white transition hover:bg-[#211b17]/85"
          onClick={onHide}
          type="button"
        >
          <ClinicalIcon className="size-[18px]" name="trash" />
        </button>
      )}
      <span className="pointer-events-none absolute bottom-[10px] left-[10px] z-10 flex max-w-[calc(100%-20px)] flex-wrap gap-[6px]">
        <span className="rounded-full bg-[#211b17]/75 px-[10px] py-[6px] text-[11px] font-semibold text-white">
          {photo.dateLabel} · {photo.time}
        </span>
        <span className="rounded-full bg-[#211b17]/75 px-[10px] py-[6px] text-[11px] font-semibold text-white">
          {photo.mode === "clinical" ? "Clinical" : "Dermoscope"}
        </span>
        <span className="max-w-full truncate rounded-full bg-[#211b17]/75 px-[10px] py-[6px] text-[11px] font-semibold text-white">
          {photo.capturedByName}
        </span>
      </span>
    </div>
  );
}

export default function PatientPhotoGalleryPage({
  patient,
  logId,
  areaId,
  digit,
  initialMode,
  currentLog,
  photos,
  onRefreshPhoto,
}: {
  patient: ClinicalPatient;
  logId: string;
  areaId: PhotoLogAreaId;
  digit: number;
  initialMode: PhotoLogMode;
  currentLog: PatientPhotoGalleryLog;
  photos: PatientPhotoGalleryPhoto[];
  onRefreshPhoto: (
    photoId: string,
  ) => Promise<PatientPhotoGalleryPhoto | null>;
}) {
  const router = useRouter();
  const initialPhoto =
    photos.find(
      (photo) => photo.logId === logId && photo.mode === initialMode,
    ) ?? photos[0];
  const [filter, setFilter] = useState<"all" | PhotoLogMode>("all");
  const [layout, setLayout] = useState<GalleryLayout>("single");
  const [splitArrangement, setSplitArrangement] =
    useState<SplitArrangement>("side-by-side");
  const [sortNewestFirst, setSortNewestFirst] = useState(true);
  const [singlePhotoId, setSinglePhotoId] = useState<string | null>(
    initialPhoto?.id ?? null,
  );
  const [paneAId, setPaneAId] = useState<string | null>(null);
  const [paneBId, setPaneBId] = useState<string | null>(null);
  const [selectedPane, setSelectedPane] = useState<PaneId>("A");
  const [linkedZoom, setLinkedZoom] = useState(false);
  const [transformA, setTransformA] =
    useState<PhotoTransform>(FIT_TO_SCREEN);
  const [transformB, setTransformB] =
    useState<PhotoTransform>(FIT_TO_SCREEN);
  const [removedPhotoIds, setRemovedPhotoIds] = useState<string[]>([]);
  const [showRemoveDialog, setShowRemoveDialog] = useState(false);

  const availablePhotos = photos.filter(
    (photo) => !removedPhotoIds.includes(photo.id),
  );
  const orderedPhotos = sortNewestFirst
    ? availablePhotos
    : [...availablePhotos].reverse();
  const visiblePhotos =
    filter === "all"
      ? orderedPhotos
      : orderedPhotos.filter((photo) => photo.mode === filter);
  const selectedPhoto =
    photos.find((photo) => photo.id === singlePhotoId) ?? null;
  const paneAPhoto = photos.find((photo) => photo.id === paneAId) ?? null;
  const paneBPhoto = photos.find((photo) => photo.id === paneBId) ?? null;
  const selectedIndex = selectedPhoto
    ? visiblePhotos.findIndex((photo) => photo.id === selectedPhoto.id)
    : -1;
  const area = getPhotoLogArea(areaId);
  const digitName = area ? getPhotoLogDigitName(area, digit) : "";

  const groupedPhotos = visiblePhotos.reduce<
    {
      logId: string;
      capturedAt: string;
      dateLabel: string;
      time: string;
      photos: PatientPhotoGalleryPhoto[];
    }[]
  >((groups, photo) => {
    const existing = groups.find((group) => group.logId === photo.logId);
    if (existing) existing.photos.push(photo);
    else {
      groups.push({
        logId: photo.logId,
        capturedAt: photo.logCapturedAt,
        dateLabel: photo.logDateLabel,
        time: photo.logTime,
        photos: [photo],
      });
    }
    return groups;
  }, []);

  function moveSelection(direction: -1 | 1) {
    if (visiblePhotos.length < 2) return;
    const currentIndex = selectedIndex < 0 ? 0 : selectedIndex;
    const nextIndex =
      (currentIndex + direction + visiblePhotos.length) % visiblePhotos.length;
    setSinglePhotoId(visiblePhotos[nextIndex].id);
  }

  function navigateToArea(nextArea: PhotoLogAreaId) {
    router.push(
      `/doctor/patients/${patient.id}/logs/${logId}/${nextArea}?mode=${initialMode}`,
    );
  }

  function navigateToDigit(nextDigit: number) {
    router.push(
      `/doctor/patients/${patient.id}/logs/${logId}/${areaId}/${nextDigit}?mode=${initialMode}`,
    );
  }

  function enterSplitView() {
    setPaneAId(singlePhotoId);
    setPaneBId(null);
    setSelectedPane("B");
    setTransformA(FIT_TO_SCREEN);
    setTransformB(FIT_TO_SCREEN);
    setLayout("split");
  }

  function leaveSplitView() {
    const lastSelectedPhotoId =
      selectedPane === "A" ? paneAId ?? paneBId : paneBId ?? paneAId;
    setSinglePhotoId(lastSelectedPhotoId ?? singlePhotoId);
    setLayout("single");
  }

  function selectThumbnail(photoId: string) {
    if (layout === "single") {
      setSinglePhotoId(photoId);
      return;
    }

    if (selectedPane === "A") {
      setPaneAId(photoId);
      if (!paneBId) setSelectedPane("B");
    } else {
      setPaneBId(photoId);
      if (!paneAId) setSelectedPane("A");
    }
  }

  function setPaneTransform(pane: PaneId, next: PhotoTransform) {
    if (linkedZoom) {
      setTransformA(next);
      setTransformB(next);
    } else if (pane === "A") {
      setTransformA(next);
    } else {
      setTransformB(next);
    }
  }

  function toggleLinkedZoom() {
    const nextLinked = !linkedZoom;
    if (nextLinked) {
      const activeTransform =
        selectedPane === "A" ? transformA : transformB;
      setTransformA(activeTransform);
      setTransformB(activeTransform);
    }
    setLinkedZoom(nextLinked);
  }

  function confirmRemove() {
    if (!selectedPhoto) return;
    const removedId = selectedPhoto.id;
    const remaining = visiblePhotos.filter((photo) => photo.id !== removedId);
    setRemovedPhotoIds((current) => [...current, removedId]);
    setSinglePhotoId(remaining[0]?.id ?? null);
    setShowRemoveDialog(false);
  }

  if (!currentLog || !area) {
    throw new Error("The requested photo gallery is unavailable.");
  }

  return (
    <main className="min-h-screen bg-[#faf8f5] pb-10">
      <header className="mx-auto flex w-full max-w-[1180px] items-center justify-between gap-4 px-5 pb-[14px] pt-[19px] sm:px-8 sm:pt-[26px] lg:px-12">
        <Link
          aria-label="Back to digit selection"
          className="flex size-[42px] shrink-0 items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[#625b56] transition hover:bg-[#f4f0ed]"
          href={`/doctor/patients/${patient.id}/logs/${logId}/${areaId}?mode=${initialMode}`}
        >
          <ClinicalIcon className="size-[20px]" name="back" />
        </Link>
        <h1 className="text-[20px] font-semibold text-[#211b17] sm:text-[23px]">
          Gallery
        </h1>
        <span aria-hidden="true" className="size-[42px]" />
      </header>

      <div className="bg-[#211f1d] text-white">
        <div className="mx-auto flex w-full max-w-[1180px] items-center gap-[18px] px-5 py-[11px] sm:gap-[24px] sm:px-8 lg:px-12">
          <label className="flex items-center gap-[7px] text-[12px] text-white/60 sm:text-[13px]">
            Area
            <select
              aria-label="Capture area"
              className="max-w-[155px] appearance-none bg-transparent text-[14px] font-medium text-white outline-none sm:max-w-none sm:text-[15px]"
              onChange={(event) =>
                navigateToArea(event.target.value as PhotoLogAreaId)
              }
              value={areaId}
            >
              {PHOTO_LOG_AREAS.map((option) => (
                <option
                  className="text-[#211b17]"
                  key={option.id}
                  value={option.id}
                >
                  {option.label}
                </option>
              ))}
            </select>
            <ClinicalIcon className="size-[14px] text-white/75" name="chevron" />
          </label>
          <label className="flex items-center gap-[7px] text-[12px] text-white/60 sm:text-[13px]">
            Digit
            <select
              aria-label={`Choose ${area.digitLabel}`}
              className="appearance-none bg-transparent text-[14px] font-medium text-white outline-none sm:text-[15px]"
              onChange={(event) => navigateToDigit(Number(event.target.value))}
              value={digit}
            >
              {[1, 2, 3, 4, 5].map((number) => (
                <option
                  className="text-[#211b17]"
                  key={number}
                  value={number}
                >
                  {number}
                </option>
              ))}
            </select>
            <ClinicalIcon className="size-[14px] text-white/75" name="chevron" />
          </label>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1180px] px-5 pb-10 pt-[22px] sm:px-8 sm:pt-[28px] lg:px-12 lg:pt-[34px]">
        <div className="mb-[18px] flex flex-wrap items-end justify-between gap-3 sm:mb-[22px]">
          <div className="min-w-0">
            <h2 className="text-[22px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#211b17] sm:text-[26px]">
              {area.label} · {area.digitLabel[0].toUpperCase()}
              {area.digitLabel.slice(1)} {digit}
            </h2>
            <p className="mt-[3px] text-[13px] text-[#827a74] sm:text-[14px]">
              {patient.name} <span className="mx-[5px]">·</span>{" "}
              {patient.hospitalNumber}
            </p>
          </div>
          <div
            aria-label="Photo layout"
            className="flex h-[43px] items-center rounded-[13px] border border-[#e5dfdb] bg-white p-[3px]"
            role="group"
          >
            <button
              aria-pressed={layout === "single"}
              className={`inline-flex h-full items-center gap-[6px] rounded-[10px] px-[12px] text-[12px] font-semibold transition sm:px-[15px] sm:text-[13px] ${
                layout === "single"
                  ? "bg-[#211b17] text-white"
                  : "text-[#625b56] hover:bg-[#faf8f5]"
              }`}
              onClick={() => {
                if (layout === "split") leaveSplitView();
              }}
              type="button"
            >
              <span aria-hidden="true">□</span>
              Single
            </button>
            <button
              aria-pressed={layout === "split"}
              className={`inline-flex h-full items-center gap-[6px] rounded-[10px] px-[12px] text-[12px] font-semibold transition sm:px-[15px] sm:text-[13px] ${
                layout === "split"
                  ? "bg-[#211b17] text-white"
                  : "text-[#625b56] hover:bg-[#faf8f5]"
              }`}
              onClick={() => {
                if (layout === "single") enterSplitView();
              }}
              type="button"
            >
              <span aria-hidden="true">◫</span>
              Split
            </button>
          </div>
          {layout === "split" && (
            <div
              aria-label="Split pane layout"
              className="hidden h-[39px] items-center rounded-[12px] border border-[#e5dfdb] bg-white p-[3px] md:flex"
              role="group"
            >
              {(["stacked", "side-by-side"] as const).map((option) => (
                <button
                  aria-pressed={splitArrangement === option}
                  className={`h-full rounded-[9px] px-[10px] text-[11px] font-semibold transition sm:px-[12px] sm:text-[12px] ${
                    splitArrangement === option
                      ? "bg-[#211b17] text-white"
                      : "text-[#625b56] hover:bg-[#faf8f5]"
                  }`}
                  key={option}
                  onClick={() => setSplitArrangement(option)}
                  type="button"
                >
                  {option === "stacked" ? "Stacked" : "Side by side"}
                </button>
              ))}
            </div>
          )}
          {layout === "split" && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                aria-pressed={linkedZoom}
                aria-describedby="linked-zoom-description"
                title={
                  linkedZoom
                    ? "Zoom and pan are linked between panes"
                    : "Zoom and pan are independent"
                }
                className={`h-[39px] rounded-[12px] border px-[11px] text-[11px] font-semibold transition sm:text-[12px] ${
                  linkedZoom
                    ? "border-[#211b17] bg-[#211b17] text-white"
                    : "border-[#e5dfdb] bg-white text-[#625b56] hover:bg-[#faf8f5]"
                }`}
                onClick={toggleLinkedZoom}
                type="button"
              >
                Link zoom and pan: {linkedZoom ? "On" : "Off"}
              </button>
              <span
                className="text-[11px] text-[#827a74]"
                id="linked-zoom-description"
              >
                Synchronizes both photos
              </span>
              <button
                className="h-[39px] rounded-[12px] border border-[#e5dfdb] bg-white px-[11px] text-[11px] font-semibold text-[#625b56] transition hover:bg-[#faf8f5] sm:text-[12px]"
                onClick={() => {
                  setTransformA(FIT_TO_SCREEN);
                  setTransformB(FIT_TO_SCREEN);
                }}
                type="button"
              >
                Reset both
              </button>
            </div>
          )}
          <p className="w-full text-right text-[12px] text-[#827a74]">
            {layout === "split"
              ? "Select a pane, then tap a thumbnail"
              : "Tap a thumbnail to view it"}
          </p>
        </div>

        <section aria-label="Photo viewer" className="min-w-0">
          {layout === "single" ? (
            selectedPhoto ? (
              <PhotoPane
                areaLabel={area.label}
                digitName={digitName}
                key={`single-${selectedPhoto.id}`}
                onHide={() => setShowRemoveDialog(true)}
                onNext={() => moveSelection(1)}
                onPrevious={() => moveSelection(-1)}
                onRefreshPhoto={onRefreshPhoto}
                onSelect={() => undefined}
                onTransformChange={() => undefined}
                paneId="A"
                photo={selectedPhoto}
                selected={false}
                showHide
                showNavigation
                number={selectedIndex >= 0 ? selectedIndex + 1 : 1}
                transform={FIT_TO_SCREEN}
              />
            ) : (
              <div className="flex aspect-[4/3] items-center justify-center rounded-[22px] border border-[#e5dfdb] bg-white text-center text-[14px] text-[#827a74]">
                No photos for this position yet
              </div>
            )
          ) : (
            <div
              className={`grid gap-[12px] sm:gap-[16px] ${
                splitArrangement === "side-by-side"
                  ? "grid-cols-1 md:grid-cols-2"
                  : "grid-cols-1"
              }`}
            >
              <PhotoPane
                areaLabel={area.label}
                digitName={digitName}
                key={`A-${paneAPhoto?.id ?? "empty"}`}
                onRefreshPhoto={onRefreshPhoto}
                onSelect={() => setSelectedPane("A")}
                onTransformChange={(next) => setPaneTransform("A", next)}
                paneId="A"
                photo={paneAPhoto}
                selected={selectedPane === "A"}
                transform={transformA}
              />
              <PhotoPane
                areaLabel={area.label}
                digitName={digitName}
                key={`B-${paneBPhoto?.id ?? "empty"}`}
                onRefreshPhoto={onRefreshPhoto}
                onSelect={() => setSelectedPane("B")}
                onTransformChange={(next) => setPaneTransform("B", next)}
                paneId="B"
                photo={paneBPhoto}
                selected={selectedPane === "B"}
                transform={transformB}
              />
            </div>
          )}
        </section>

        <section aria-label="Photo thumbnails" className="mt-[24px] min-w-0">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[12px] font-bold tracking-[0.1em] text-[#827a74] sm:text-[13px]">
              ALL PHOTOS · {visiblePhotos.length}
            </h3>
            <button
              className="inline-flex items-center gap-[6px] rounded-[9px] px-[8px] py-[6px] text-[12px] font-semibold text-[#625b56] hover:bg-white sm:text-[13px]"
              onClick={() => setSortNewestFirst((current) => !current)}
              type="button"
            >
              <span aria-hidden="true">↕</span>
              {sortNewestFirst ? "Newest first" : "Oldest first"}
            </button>
          </div>

          <div
            aria-label="Filter photos by mode"
            className="mt-[11px] flex gap-[7px] overflow-x-auto pb-[2px]"
            role="group"
          >
            {[
              { id: "all" as const, label: "All" },
              { id: "clinical" as const, label: "Clinical" },
              { id: "dermoscope" as const, label: "Dermoscope" },
            ].map((option) => (
              <button
                aria-pressed={filter === option.id}
                className={`h-[39px] shrink-0 rounded-full border px-[14px] text-[12px] font-semibold transition sm:h-[42px] sm:text-[13px] ${
                  filter === option.id
                    ? "border-[#ffb697] bg-[#fff0e8] text-[#d94b00]"
                    : "border-[#e5dfdb] bg-white text-[#625b56] hover:border-[#d1c8c2]"
                }`}
                key={option.id}
                onClick={() => setFilter(option.id)}
                type="button"
              >
                {option.label}
              </button>
            ))}
          </div>

          {layout === "split" && (
            <div aria-live="polite" className="mt-3 flex flex-wrap gap-2">
              {paneAPhoto && !visiblePhotos.some((photo) => photo.id === paneAPhoto.id) && (
                <span className="rounded-full bg-[#fff0e8] px-3 py-1 text-[11px] font-semibold text-[#a23a00]">
                  Pane A photo is hidden by this filter
                </span>
              )}
              {paneBPhoto && !visiblePhotos.some((photo) => photo.id === paneBPhoto.id) && (
                <span className="rounded-full bg-[#fff0e8] px-3 py-1 text-[11px] font-semibold text-[#a23a00]">
                  Pane B photo is hidden by this filter
                </span>
              )}
            </div>
          )}

          {groupedPhotos.length ? (
            <div className="mt-[16px] space-y-[18px]">
              {groupedPhotos.map((group) => (
                <section aria-label={group.dateLabel} key={group.logId}>
                  <h4 className="mb-[8px] flex flex-wrap items-baseline gap-[8px] text-[14px] font-semibold text-[#211b17] sm:text-[15px]">
                    {group.dateLabel}
                    <span className="text-[12px] font-normal text-[#827a74] sm:text-[13px]">
                      {group.time} · {group.photos.length}{" "}
                      {group.photos.length === 1 ? "photo" : "photos"}
                    </span>
                  </h4>
                  <div className="flex gap-[9px] overflow-x-auto pb-[3px]">
                    {group.photos.map((photo) => {
                      const isSingleSelected = singlePhotoId === photo.id;
                      const paneLabels = [
                        ...(paneAId === photo.id ? ["A"] : []),
                        ...(paneBId === photo.id ? ["B"] : []),
                      ];
                      const isSelected =
                        layout === "single"
                          ? isSingleSelected
                          : paneLabels.length > 0;
                      return (
                        <button
                          aria-label={`View ${photo.mode} photo from ${group.dateLabel}${
                            paneLabels.length
                              ? `, selected in pane ${paneLabels.join(" and ")}`
                              : ""
                          }`}
                          aria-pressed={isSelected}
                          className={`relative size-[104px] shrink-0 overflow-hidden rounded-[15px] border-[3px] bg-white transition sm:size-[118px] ${
                            isSelected
                              ? "border-[#f45b0a]"
                              : "border-transparent hover:border-[#e5dfdb]"
                          }`}
                          key={photo.id}
                          onClick={() => selectThumbnail(photo.id)}
                          type="button"
                        >
                          <img
                            alt={`${photo.mode} nail photo from ${group.dateLabel}`}
                            className="size-full object-cover"
                            src={photo.thumbnailUrl ?? photo.displayUrl}
                          />
                          <span className="absolute bottom-[5px] left-[5px] flex size-[21px] items-center justify-center rounded-full bg-[#211b17]/70 text-[10px] font-bold text-white">
                            {photo.mode === "clinical" ? "C" : "D"}
                          </span>
                          {paneLabels.length > 0 && (
                            <span className="absolute right-[4px] top-[4px] rounded-full bg-[#f45b0a] px-[6px] py-[3px] text-[9px] font-bold text-white">
                              {paneLabels.join("/")}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <p className="mt-[16px] rounded-[17px] border border-[#e5dfdb] bg-white px-4 py-6 text-center text-[13px] text-[#827a74]">
              {availablePhotos.length
                ? "No photos match this filter."
                : "No photos for this position yet"}
            </p>
          )}
        </section>
        <p className="mt-[24px] text-center text-[11px] leading-[1.4] text-[#918982]">
          Photos are shown read-only. No patient record is changed.
        </p>
      </div>

      {showRemoveDialog && selectedPhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-5 py-6">
          <section
            aria-labelledby="hide-photo-title"
            aria-modal="true"
            className="w-full max-w-[420px] rounded-[21px] bg-white p-[20px] text-[#211b17] shadow-2xl sm:p-[24px]"
            role="dialog"
          >
            <h2
              className="text-[18px] font-semibold"
              id="hide-photo-title"
            >
              Hide this photo from the gallery?
            </h2>
            <p className="mt-[7px] text-[13px] leading-[1.5] text-[#716a65]">
              This only hides the photo until the page reloads. No patient
              record is changed.
            </p>
            <div className="mt-[17px] grid grid-cols-2 gap-[9px]">
              <button
                className="h-[44px] rounded-[13px] border border-[#e5dfdb] bg-[#faf8f5] text-[13px] font-semibold"
                onClick={() => setShowRemoveDialog(false)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="h-[44px] rounded-[13px] bg-[#b42318] text-[13px] font-semibold text-white"
                onClick={confirmRemove}
                type="button"
              >
                Hide
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
