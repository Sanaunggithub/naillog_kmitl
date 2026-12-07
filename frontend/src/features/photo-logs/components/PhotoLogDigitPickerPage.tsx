"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type KeyboardEvent } from "react";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import type { ClinicalPatient } from "@/features/patients/data/clinical-patients";
import { PhotoLogPatientCard } from "@/features/photo-logs/components/PhotoLogPatientCard";
import {
  getPhotoLogDigitName,
  type PhotoLogArea,
  type PhotoLogMode,
} from "@/features/photo-logs/data/photo-log-creation";

const HAND_HEIGHTS: Record<number, number> = {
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

function DigitDiagram({
  area,
  selectedDigit,
  onSelect,
}: {
  area: PhotoLogArea;
  selectedDigit: number | null;
  onSelect: (digit: number) => void;
}) {
  const isHand = area.anatomy === "hand";
  const digits = area.side === "R" ? [1, 2, 3, 4, 5] : [5, 4, 3, 2, 1];
  const heights = isHand ? HAND_HEIGHTS : TOE_HEIGHTS;
  const widths: Record<number, number> = isHand
    ? { 1: 68, 2: 68, 3: 68, 4: 68, 5: 68 }
    : { 1: 68, 2: 66, 3: 64, 4: 62, 5: 60 };

  function handleDigitKeyDown(
    event: KeyboardEvent<SVGGElement>,
    digit: number,
  ) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect(digit);
    }
  }

  return (
    <svg
      aria-label={`Select a ${area.digitLabel} on the ${area.label} illustration`}
      className="mx-auto block h-[380px] w-full max-w-[620px] sm:h-[390px] lg:h-[410px]"
      preserveAspectRatio="none"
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
        const isSelected = selectedDigit === digit;
        const rotation =
          isHand && digit === 1 ? (area.side === "L" ? 20 : -20) : 0;
        const centerX = x + width / 2;
        const centerY = y + height / 2;
        const shapeTransform = rotation
          ? `rotate(${rotation} ${centerX} ${centerY})`
          : undefined;

        return (
          <g
            aria-label={`${area.digitLabel} ${digit}, ${getPhotoLogDigitName(area, digit)}`}
            aria-pressed={isSelected}
            className="cursor-pointer outline-none focus-visible:opacity-80"
            key={digit}
            onClick={() => onSelect(digit)}
            onKeyDown={(event) => handleDigitKeyDown(event, digit)}
            role="button"
            tabIndex={0}
          >
            <g transform={shapeTransform}>
              <path
                d={`M ${x} ${y + 24} A ${width / 2} 24 0 0 1 ${x + width} ${y + 24} V ${y + height - 16} Q ${x + width} ${y + height} ${x + width - 16} ${y + height} H ${x + 16} Q ${x} ${y + height} ${x} ${y + height - 16} Z`}
                fill={isSelected ? "#fff0e8" : "#faf8f5"}
                stroke={isSelected ? "#f45b0a" : "#e5dfdb"}
                strokeWidth={isSelected ? 3 : 2}
              />
              <path
                d={`M ${x} ${y + 24} H ${x + width}`}
                fill="none"
                stroke={isSelected ? "#f45b0a" : "#e5dfdb"}
                strokeWidth="2"
              />
            </g>
            <text
              fill={isSelected ? "#d94b00" : "#625b56"}
              fontSize="19"
              fontWeight="600"
              textAnchor="middle"
              x={centerX}
              y="276"
            >
              {digit}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export default function PhotoLogDigitPickerPage({
  area,
  mode,
  patient,
  returnToProfile,
}: {
  area: PhotoLogArea;
  mode: PhotoLogMode;
  patient: ClinicalPatient;
  returnToProfile: boolean;
}) {
  const router = useRouter();
  const [selectedDigit, setSelectedDigit] = useState<number | null>(null);
  const isHand = area.anatomy === "hand";
  const digitName =
    selectedDigit === null
      ? ""
      : getPhotoLogDigitName(area, selectedDigit);

  function selectDigit(digit: number) {
    setSelectedDigit(digit);
    const search = new URLSearchParams({
      area: area.id,
      digit: String(digit),
      mode,
      patientId: patient.id,
    });
    if (returnToProfile) search.set("returnTo", "profile");
    router.push(`/doctor/photo-logs/new/capture?${search.toString()}`);
  }

  return (
    <main className="min-h-screen bg-[#faf8f5]">
      <div className="mx-auto w-full max-w-[980px] px-6 pb-[20px] pt-[26px] sm:px-8 sm:pt-[32px] lg:px-12 lg:pt-[40px]">
        <header className="flex items-center gap-[13px] sm:gap-[16px]">
          <Link
            aria-label="Back to capture area"
            className="flex size-[48px] shrink-0 items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[#625b56] transition hover:bg-[#f7f4f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
            href={`/doctor/photo-logs/new?mode=${mode}&patientId=${patient.id}${returnToProfile ? "&returnTo=profile" : ""}`}
          >
            <ClinicalIcon className="size-[21px]" name="back" />
          </Link>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium leading-[1.4] text-[#918982] sm:text-[14px]">
              {mode === "clinical" ? "Clinical" : "Dermoscope"}
              <span className="mx-[8px]">·</span>
              <span className="font-semibold text-[#d94b00]">
                {area.label}
              </span>
            </p>
            <h1 className="mt-[3px] text-[20px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#211b17] sm:text-[22px]">
              Pick a {isHand ? "finger" : "toe"}
            </h1>
          </div>
        </header>

        <div className="mt-[21px] sm:mt-[24px]">
          <PhotoLogPatientCard patient={patient} />
        </div>

        <section
          aria-label={`${area.label} ${area.pluralLabel}`}
          className="mt-[18px] rounded-[26px] border border-[#e5dfdb] bg-white px-[13px] pb-[17px] pt-[15px] sm:mt-[20px] sm:rounded-[30px] sm:px-[22px] sm:pb-[20px] sm:pt-[19px]"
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

          <DigitDiagram
            area={area}
            onSelect={selectDigit}
            selectedDigit={selectedDigit}
          />

          <p
            aria-live="polite"
            className="mt-[1px] text-center text-[13px] leading-[1.4] text-[#918982] sm:text-[14px]"
          >
            {selectedDigit === null
              ? `Tap a ${area.digitLabel} on the illustration to open capture`
              : `${digitName} selected`}
          </p>
        </section>
      </div>
    </main>
  );
}
