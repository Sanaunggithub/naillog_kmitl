"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type KeyboardEvent } from "react";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import type { ClinicalPatient } from "@/features/patients/data/clinical-patients";
import { PatientPhotoLogHeader } from "@/features/photo-logs/components/PatientPhotoLogHeader";
import {
  getPhotoLogDigitName,
  type PhotoLogArea,
  type PhotoLogMode,
} from "@/features/photo-logs/data/photo-log-creation";
import type {
  PatientPhotoGalleryLog,
  PatientPhotoGalleryPhoto,
} from "@/features/photo-logs/data/patient-photo-gallery";

const FINGER_HEIGHTS: Record<number, number> = {
  1: 148,
  2: 188,
  3: 210,
  4: 190,
  5: 160,
};

const TOE_HEIGHTS: Record<number, number> = {
  1: 154,
  2: 138,
  3: 122,
  4: 106,
  5: 92,
};

function DigitPickerIllustration({
  area,
  counts,
  onSelect,
}: {
  area: PhotoLogArea;
  counts: number[];
  onSelect: (digit: number) => void;
}) {
  const isHand = area.anatomy === "hand";
  const digits = area.side === "R" ? [1, 2, 3, 4, 5] : [5, 4, 3, 2, 1];
  const heights = isHand ? FINGER_HEIGHTS : TOE_HEIGHTS;
  const widths: Record<number, number> = isHand
    ? { 1: 68, 2: 68, 3: 68, 4: 68, 5: 68 }
    : { 1: 68, 2: 66, 3: 64, 4: 62, 5: 60 };

  function handleKeyDown(event: KeyboardEvent<SVGGElement>, digit: number) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect(digit);
    }
  }

  return (
    <svg
      aria-label={`Choose a ${area.digitLabel} on the ${area.label}`}
      className="mx-auto block h-[330px] w-full max-w-[640px] sm:h-[390px] lg:h-[410px]"
      preserveAspectRatio="xMidYMid meet"
      role="group"
      viewBox="0 0 500 450"
    >
      {isHand ? (
        <path
          d="M18 350 C24 315 98 300 250 300 C402 300 476 315 482 350 L482 389 Q482 414 457 414 H43 Q18 414 18 389 Z"
          fill="#faf8f5"
          stroke="#e5dfdb"
          strokeWidth="2"
        />
      ) : (
        <path
          d="M20 355 C25 315 91 302 250 302 C409 302 475 315 480 355 C486 389 393 423 250 423 C107 423 14 389 20 355 Z"
          fill="#faf8f5"
          stroke="#e5dfdb"
          strokeWidth="2"
        />
      )}

      {digits.map((digit, index) => {
        const width = widths[digit];
        const height = heights[digit];
        const x = 20 + index * 92 + (68 - width) / 2;
        const y = isHand
          ? digit === 1
            ? 112
            : 248 - height
          : 248 - height;
        const centerX = x + width / 2;
        const centerY = y + height / 2;
        const rotation =
          isHand && digit === 1 ? (area.side === "L" ? 20 : -20) : 0;
        const transform = rotation
          ? `rotate(${rotation} ${centerX} ${centerY})`
          : undefined;
        const count = counts[digit - 1];
        const hasPhotos = count > 0;
        const label = `${area.digitLabel} ${digit}, ${getPhotoLogDigitName(
          area,
          digit,
        )}, ${count} ${count === 1 ? "photo" : "photos"} in this log`;

        return (
          <g
            aria-label={label}
            className="cursor-pointer outline-none"
            key={digit}
            onClick={() => onSelect(digit)}
            onKeyDown={(event) => handleKeyDown(event, digit)}
            role="button"
            tabIndex={0}
          >
            <g transform={transform}>
              <path
                d={`M ${x} ${y + 24} A ${width / 2} 24 0 0 1 ${x + width} ${y + 24} V ${y + height - 16} Q ${x + width} ${y + height} ${x + width - 16} ${y + height} H ${x + 16} Q ${x} ${y + height} ${x} ${y + height - 16} Z`}
                fill={hasPhotos ? "#fde9e1" : "#faf8f5"}
                stroke={hasPhotos ? "#f45b0a" : "#e5dfdb"}
                strokeWidth={hasPhotos ? 2.5 : 2}
              />
              <path
                d={`M ${x} ${y + 24} H ${x + width}`}
                fill="none"
                stroke={hasPhotos ? "#f45b0a" : "#e5dfdb"}
                strokeWidth="2"
              />
            </g>
            <text
              fill={hasPhotos ? "#d94b00" : "#625b56"}
              fontSize="19"
              fontWeight="600"
              textAnchor="middle"
              x={centerX}
              y="276"
            >
              {digit}
            </text>
            <rect
              fill={hasPhotos ? "#d94b00" : "#fff"}
              height="27"
              rx="13.5"
              stroke={hasPhotos ? "#d94b00" : "#e5dfdb"}
              strokeDasharray={hasPhotos ? undefined : "4 3"}
              width="34"
              x={centerX - 17}
              y="287"
            />
            <text
              fill={hasPhotos ? "#fff" : "#918982"}
              fontSize="13"
              fontWeight="600"
              textAnchor="middle"
              x={centerX}
              y="305"
            >
              {count}
            </text>
            <rect
              aria-hidden="true"
              className="fill-transparent focus:stroke-[#d94b00]"
              height={height + 14}
              rx="17"
              stroke="transparent"
              strokeWidth="3"
              transform={transform}
              width={width + 14}
              x={x - 7}
              y={y - 7}
            />
          </g>
        );
      })}
    </svg>
  );
}

export default function PatientPhotoLogAreaPage({
  patient,
  log,
  area,
  mode,
  photos,
}: {
  patient: ClinicalPatient;
  log: PatientPhotoGalleryLog;
  area: PhotoLogArea;
  mode: PhotoLogMode;
  photos: PatientPhotoGalleryPhoto[];
}) {
  const router = useRouter();
  const [selectedDigit, setSelectedDigit] = useState<number | null>(null);
  const counts = Array.from({ length: 5 }, (_, index) =>
    photos.filter(
      (photo) =>
        photo.areaId === area.id &&
        photo.digit === index + 1 &&
        photo.mode === mode,
    ).length,
  );
  const digitName =
    selectedDigit === null
      ? ""
      : getPhotoLogDigitName(area, selectedDigit);

  function selectDigit(digit: number) {
    setSelectedDigit(digit);
    router.push(
      `/doctor/patients/${patient.id}/logs/${log.id}/${area.id}/${digit}?mode=${mode}`,
    );
  }

  return (
    <main className="min-h-screen bg-[#faf8f5] pb-[76px]">
      <div className="mx-auto w-full max-w-[980px] px-5 pb-[22px] pt-[22px] sm:px-8 sm:pt-[30px] lg:px-12 lg:pt-[38px]">
        <header className="flex items-center gap-[13px] sm:gap-[16px]">
          <Link
            aria-label="Back to photo log"
            className="flex size-[44px] shrink-0 items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[#625b56] transition hover:bg-[#f4f0ed] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
            href={`/doctor/patients/${patient.id}/logs/${log.id}?mode=${mode}`}
          >
            <ClinicalIcon className="size-[20px]" name="back" />
          </Link>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium text-[#918982] sm:text-[14px]">
              Log {log.dateLabel}
              <span className="mx-[7px]">·</span>
              <span className="font-semibold text-[#d94b00]">{area.label}</span>
            </p>
            <h1 className="mt-[3px] text-[19px] font-semibold text-[#211b17] sm:text-[22px]">
              Pick a {area.anatomy === "hand" ? "finger" : "toe"} to view
            </h1>
          </div>
        </header>

        <div className="mt-[18px] sm:mt-[22px]">
          <PatientPhotoLogHeader patient={patient} />
        </div>

        <section
          aria-label={`${area.label} ${area.pluralLabel}`}
          className="mt-[17px] rounded-[26px] border border-[#e5dfdb] bg-white px-[13px] pb-[13px] pt-[15px] sm:mt-[20px] sm:rounded-[30px] sm:px-[22px] sm:pb-[18px] sm:pt-[19px]"
        >
          <div className="mb-[3px] flex items-center justify-between gap-3">
            {area.side === "L" ? (
              <span className="flex size-[32px] shrink-0 items-center justify-center rounded-full border border-[#e5dfdb] bg-[#faf8f5] text-[13px] font-semibold text-[#625b56]">
                L
              </span>
            ) : (
              <span aria-hidden="true" className="size-[32px]" />
            )}
            <h2 className="text-center text-[15px] font-semibold leading-[1.4] text-[#625b56] sm:text-[17px]">
              {area.label} <span className="mx-[4px]">·</span>{" "}
              {area.pluralLabel}
            </h2>
            {area.side === "R" ? (
              <span className="flex size-[32px] shrink-0 items-center justify-center rounded-full border border-[#e5dfdb] bg-[#faf8f5] text-[13px] font-semibold text-[#625b56]">
                R
              </span>
            ) : (
              <span aria-hidden="true" className="size-[32px]" />
            )}
          </div>

          <DigitPickerIllustration
            area={area}
            counts={counts}
            onSelect={selectDigit}
          />

          <p
            aria-live="polite"
            className="mt-[1px] text-center text-[12px] leading-[1.4] text-[#918982] sm:text-[14px]"
          >
            {selectedDigit === null
              ? `Tap any ${area.digitLabel} to open its photo gallery`
              : `${digitName} selected`}
          </p>
        </section>
      </div>
      <footer className="fixed inset-x-0 bottom-0 z-10 border-t border-[#e5dfdb] bg-white/95 px-5 py-[13px] backdrop-blur sm:py-[15px]">
        <div className="mx-auto flex w-full max-w-[980px] items-center justify-center gap-[18px] text-[12px] text-[#625b56] sm:gap-[25px] sm:text-[14px]">
          <span className="inline-flex items-center gap-[7px]">
            <span className="size-[12px] rounded-[4px] bg-[#f45b0a]" />
            Photos in this log
          </span>
          <span className="inline-flex items-center gap-[7px]">
            <span className="size-[12px] rounded-[4px] border border-dashed border-[#d9d3cf]" />
            None this visit
          </span>
        </div>
      </footer>
    </main>
  );
}
