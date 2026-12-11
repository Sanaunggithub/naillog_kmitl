"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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

function PhotoFrame({
  photo,
  number,
  onPrevious,
  onNext,
  onHide,
  splitPhoto,
  areaLabel,
  digitName,
}: {
  photo: PatientPhotoGalleryPhoto;
  number: number;
  onPrevious: () => void;
  onNext: () => void;
  onHide: () => void;
  splitPhoto?: PatientPhotoGalleryPhoto;
  areaLabel: string;
  digitName: string;
}) {
  const images = splitPhoto ? [photo, splitPhoto] : [photo];

  return (
    <div
      aria-label={splitPhoto ? "Split photo comparison" : "Selected photo"}
      className={`relative grid aspect-[4/3] w-full overflow-hidden rounded-[22px] bg-[#a8bdc4] sm:rounded-[26px] ${
        splitPhoto ? "grid-cols-2" : "grid-cols-1"
      }`}
      role="group"
    >
      {images.map((image, index) => (
        <div
          className="relative min-w-0 overflow-hidden bg-[#a8bdc4]"
          key={image.id}
        >
          <img
            alt={`${image.mode} nail photo for ${areaLabel}, ${digitName}, ${image.dateLabel}`}
            className="size-full object-contain"
            src={image.thumbnailUrl ?? image.originalUrl}
          />
          <span className="absolute bottom-[12px] left-[12px] flex flex-wrap gap-[6px] sm:bottom-[15px] sm:left-[15px]">
            <span className="rounded-full bg-[#211b17]/75 px-[11px] py-[6px] text-[11px] font-semibold text-white sm:text-[12px]">
              {image.dateLabel.replace(/^[^,]+, /, "")} · {image.time}
            </span>
            <span className="rounded-full bg-[#211b17]/75 px-[11px] py-[6px] text-[11px] font-semibold text-white sm:text-[12px]">
              {image.mode === "clinical" ? "Clinical" : "Dermoscope"}
            </span>
          </span>
          {splitPhoto && (
            <span className="absolute left-[10px] top-[10px] rounded-full bg-[#211b17]/70 px-[9px] py-[4px] text-[10px] font-semibold text-white">
              {index === 0 ? "A" : "B"}
            </span>
          )}
        </div>
      ))}

      <button
        aria-label="Hide photo from this view"
        className="absolute left-[13px] top-[13px] z-10 flex size-[42px] items-center justify-center rounded-full bg-[#211b17]/65 text-white transition hover:bg-[#211b17]/85 sm:left-[16px] sm:top-[16px] sm:size-[48px]"
        onClick={onHide}
        type="button"
      >
        <ClinicalIcon className="size-[19px]" name="trash" />
      </button>
      <span className="absolute right-[13px] top-[13px] z-10 rounded-full bg-[#211b17]/70 px-[12px] py-[7px] text-[12px] font-semibold text-white sm:right-[16px] sm:top-[16px] sm:px-[14px]">
        {number}
      </span>
      {!splitPhoto && (
        <>
          <button
            aria-label="Previous photo"
            className="absolute left-[12px] top-1/2 z-10 flex size-[50px] -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#211b17] transition hover:bg-white sm:left-[16px] sm:size-[58px]"
            onClick={onPrevious}
            type="button"
          >
            <ClinicalIcon className="size-[22px] rotate-180" name="chevron" />
          </button>
          <button
            aria-label="Next photo"
            className="absolute right-[12px] top-1/2 z-10 flex size-[50px] -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#211b17] transition hover:bg-white sm:right-[16px] sm:size-[58px]"
            onClick={onNext}
            type="button"
          >
            <ClinicalIcon className="size-[22px]" name="chevron" />
          </button>
        </>
      )}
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
}: {
  patient: ClinicalPatient;
  logId: string;
  areaId: PhotoLogAreaId;
  digit: number;
  initialMode: PhotoLogMode;
  currentLog: PatientPhotoGalleryLog;
  photos: PatientPhotoGalleryPhoto[];
}) {
  const router = useRouter();
  const initialPhoto =
    photos.find(
      (photo) => photo.logId === logId && photo.mode === initialMode,
    ) ?? photos[0];
  const [filter, setFilter] = useState<"all" | PhotoLogMode>("all");
  const [layout, setLayout] = useState<"single" | "split">("single");
  const [sortNewestFirst, setSortNewestFirst] = useState(true);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(
    initialPhoto?.id ?? null,
  );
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
    visiblePhotos.find((photo) => photo.id === selectedPhotoId) ??
    visiblePhotos[0];
  const selectedIndex = selectedPhoto
    ? visiblePhotos.findIndex((photo) => photo.id === selectedPhoto.id)
    : -1;
  const splitEntry =
    layout === "split" && selectedIndex >= 0
      ? visiblePhotos[(selectedIndex + 1) % visiblePhotos.length]
      : undefined;
  const area = getPhotoLogArea(areaId);
  const digitName = area ? getPhotoLogDigitName(area, digit) : "";

  useEffect(() => {
    if (selectedPhoto && selectedPhoto.id !== selectedPhotoId) {
      setSelectedPhotoId(selectedPhoto.id);
    }
  }, [selectedPhoto, selectedPhotoId]);

  const groupedPhotos = visiblePhotos.reduce<
    { logId: string; photos: PatientPhotoGalleryPhoto[] }[]
  >((groups, photo) => {
    const existing = groups.find((group) => group.logId === photo.logId);
    if (existing) existing.photos.push(photo);
    else groups.push({ logId: photo.logId, photos: [photo] });
    return groups;
  }, []);

  function moveSelection(direction: -1 | 1) {
    if (visiblePhotos.length < 2 || selectedIndex < 0) return;
    const nextIndex =
      (selectedIndex + direction + visiblePhotos.length) % visiblePhotos.length;
    setSelectedPhotoId(visiblePhotos[nextIndex].id);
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

  function confirmRemove() {
    if (!selectedPhoto) return;
    const removedId = selectedPhoto.id;
    const currentIndex = selectedIndex;
    const remaining = visiblePhotos.filter((photo) => photo.id !== removedId);
    setRemovedPhotoIds((current) => [...current, removedId]);
    setSelectedPhotoId(
      remaining[Math.min(currentIndex, remaining.length - 1)]?.id ?? null,
    );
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
                <option className="text-[#211b17]" key={option.id} value={option.id}>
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
                <option className="text-[#211b17]" key={number} value={number}>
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
            {(["single", "split"] as const).map((option) => (
              <button
                aria-pressed={layout === option}
                className={`inline-flex h-full items-center gap-[6px] rounded-[10px] px-[12px] text-[12px] font-semibold transition sm:px-[15px] sm:text-[13px] ${
                  layout === option
                    ? "bg-[#211b17] text-white"
                    : "text-[#625b56] hover:bg-[#faf8f5]"
                }`}
                key={option}
                onClick={() => setLayout(option)}
                type="button"
              >
                <span aria-hidden="true">{option === "single" ? "□" : "◫"}</span>
                {option === "single" ? "Single" : "Split"}
              </button>
            ))}
          </div>
          <p className="w-full text-right text-[12px] text-[#827a74] lg:w-auto">
            Tap a thumbnail to view it
          </p>
        </div>

        <div className="grid gap-[27px] lg:grid-cols-[minmax(0,1.12fr)_minmax(360px,0.88fr)] lg:gap-[30px]">
          <section aria-label="Photo viewer" className="min-w-0">
            {selectedPhoto ? (
              <PhotoFrame
                number={selectedIndex + 1}
                onNext={() => moveSelection(1)}
                onPrevious={() => moveSelection(-1)}
                onHide={() => setShowRemoveDialog(true)}
                photo={selectedPhoto}
                splitPhoto={splitEntry}
                areaLabel={area.label}
                digitName={digitName}
              />
            ) : (
              <div className="flex aspect-[4/3] items-center justify-center rounded-[22px] border border-[#e5dfdb] bg-white text-center text-[14px] text-[#827a74]">
                No photos are available for this digit.
              </div>
            )}
          </section>

          <section aria-label="Photo thumbnails" className="min-w-0">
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

            {groupedPhotos.length ? (
              <div className="mt-[16px] space-y-[18px]">
                {groupedPhotos.map((group) => {
                  const log = group.photos[0];
                  return (
                    <section aria-label={log.dateLabel} key={group.logId}>
                      <h4 className="mb-[8px] flex flex-wrap items-baseline gap-[8px] text-[14px] font-semibold text-[#211b17] sm:text-[15px]">
                        {log.dateLabel.replace(/^[^,]+, /, "")}
                        <span className="text-[12px] font-normal text-[#827a74] sm:text-[13px]">
                          {log.time} · {group.photos.length}{" "}
                          {group.photos.length === 1 ? "photo" : "photos"}
                        </span>
                      </h4>
                      <div className="flex gap-[9px] overflow-x-auto pb-[3px]">
                        {group.photos.map((photo) => {
                          const isSelected = selectedPhoto?.id === photo.id;
                          return (
                            <button
                              aria-label={`View ${photo.mode} photo from ${log.dateLabel}`}
                              aria-pressed={isSelected}
                              className={`relative size-[104px] shrink-0 overflow-hidden rounded-[15px] border-[3px] bg-white transition sm:size-[118px] ${
                                isSelected
                                  ? "border-[#f45b0a]"
                                  : "border-transparent hover:border-[#e5dfdb]"
                              }`}
                              key={photo.id}
                              onClick={() => setSelectedPhotoId(photo.id)}
                              type="button"
                            >
                              <img
                                alt={`${photo.mode} nail photo from ${log.dateLabel}`}
                                className="size-full object-cover"
                                src={photo.thumbnailUrl ?? photo.originalUrl}
                              />
                              <span className="absolute bottom-[5px] left-[5px] flex size-[21px] items-center justify-center rounded-full bg-[#211b17]/70 text-[10px] font-bold text-white">
                                {photo.mode === "clinical" ? "C" : "D"}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            ) : (
              <p className="mt-[16px] rounded-[17px] border border-[#e5dfdb] bg-white px-4 py-6 text-center text-[13px] text-[#827a74]">
                No photos match this filter.
              </p>
            )}
          </section>
        </div>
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
