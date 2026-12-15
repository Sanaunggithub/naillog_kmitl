"use client";

import Link from "next/link";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import type { ClinicalPatient } from "@/features/patients/data/clinical-patients";
import { AreaIcon } from "@/features/photo-logs/components/AreaIcon";
import { PhotoLogPatientCard } from "@/features/photo-logs/components/PhotoLogPatientCard";
import {
  PHOTO_LOG_AREAS,
  type PhotoLogMode,
} from "@/features/photo-logs/data/photo-log-creation";

const MODE_DESCRIPTION: Record<PhotoLogMode, string> = {
  clinical: "Standard camera photo of the visible nail and surrounding skin.",
  dermoscope: "Close-up dermoscope photo of the nail and surrounding skin.",
};

function AreaCard({
  area,
  mode,
  patient,
  returnToProfile,
}: {
  area: (typeof PHOTO_LOG_AREAS)[number];
  mode: PhotoLogMode;
  patient: ClinicalPatient;
  returnToProfile: boolean;
}) {
  return (
    <Link
      aria-label={`Choose ${area.label}`}
      className="relative flex min-h-[220px] flex-col items-center justify-center gap-[8px] bg-white px-3 py-7 text-center transition hover:bg-[#fffaf7] focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#c95708] sm:min-h-[236px] lg:min-h-[254px]"
      href={`/doctor/photo-logs/new/${area.id}?mode=${mode}&patientId=${patient.id}${returnToProfile ? "&returnTo=profile" : ""}`}
    >
      <span className="absolute left-[13px] top-[13px] flex size-[30px] items-center justify-center rounded-full border border-[#e5dfdb] bg-[#faf8f5] text-[13px] font-semibold text-[#625b56]">
        {area.side}
      </span>
      <AreaIcon
        area={area.iconArea}
        aria-hidden
        className="mb-[6px] size-[34px] text-[#625b56]"
      />
      <span className="text-[17px] font-semibold leading-[1.3] text-[#211b17] sm:text-[18px]">
        {area.label}
      </span>
      <span className="text-[13px] leading-[1.35] text-[#918982] sm:text-[14px]">
        {area.pluralLabel}
      </span>
    </Link>
  );
}

export default function PhotoLogCreationPage({
  initialMode,
  patient,
  returnToProfile,
}: {
  initialMode: PhotoLogMode;
  patient: ClinicalPatient;
  returnToProfile: boolean;
}) {
  const mode = initialMode;

  return (
    <main className="min-h-screen bg-[#faf8f5]">
      <div className="mx-auto w-full max-w-[1040px] px-6 pb-[20px] pt-[26px] sm:px-8 sm:pt-[32px] lg:px-12 lg:pt-[40px]">
        <header className="relative flex min-h-[48px] items-center justify-center">
          <Link
            aria-label="Back to patient profile"
            className="absolute left-0 flex size-[48px] items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[#625b56] transition hover:bg-[#f7f4f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
            href={
              returnToProfile
                ? `/doctor/patients/${patient.id}`
                : "/doctor/home"
            }
          >
            <ClinicalIcon className="size-[21px]" name="back" />
          </Link>
          <h1 className="text-[19px] font-semibold leading-[1.3] text-[#625b56] sm:text-[21px]">
            New photo log
          </h1>
        </header>

        <div className="mt-[22px] sm:mt-[24px]">
          <PhotoLogPatientCard patient={patient} />
        </div>

        <section className="mt-[28px] sm:mt-[31px]">
          <h2 className="mb-[11px] text-[13px] font-bold uppercase tracking-[0.1em] text-[#918982] sm:mb-[13px] sm:text-[14px]">
            Imaging mode
          </h2>
          <div
            aria-label="Imaging mode"
            className="grid h-[69px] grid-cols-2 rounded-[20px] border border-[#e5dfdb] bg-[#faf8f5] p-[5px] sm:h-[74px] sm:rounded-[22px] sm:p-[6px]"
            role="group"
          >
            {(["clinical", "dermoscope"] as const).map((option) => {
              const isSelected = mode === option;
              const label =
                option === "clinical" ? "Clinical" : "Dermoscope";

              return (
                <Link
                  aria-current={isSelected ? "page" : undefined}
                  aria-label={`${label} imaging mode`}
                  className={`flex items-center justify-center rounded-[15px] text-[15px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#c95708] sm:rounded-[17px] sm:text-[17px] ${
                    isSelected
                      ? "bg-[#f45b0a] text-white"
                      : "text-[#625b56] hover:bg-white"
                  }`}
                  href={`/doctor/photo-logs/new?mode=${option}&patientId=${patient.id}${returnToProfile ? "&returnTo=profile" : ""}`}
                  key={option}
                >
                  {label}
                </Link>
              );
            })}
          </div>
          <p
            aria-live="polite"
            className="mt-[12px] min-h-[22px] text-[14px] leading-[1.5] text-[#918982] sm:text-[15px]"
          >
            {MODE_DESCRIPTION[mode]}
          </p>
        </section>

        <section className="mt-[30px] sm:mt-[34px]">
          <h2 className="mb-[12px] text-[13px] font-bold uppercase tracking-[0.1em] text-[#918982] sm:mb-[14px] sm:text-[14px]">
            Capture area
          </h2>
          <div className="grid grid-cols-2 overflow-hidden rounded-[26px] border border-[#e5dfdb] bg-[#e5dfdb] sm:rounded-[29px]">
            {PHOTO_LOG_AREAS.map((area, index) => (
              <div
                className={`${index < 2 ? "border-b border-[#e5dfdb]" : ""} ${
                  index % 2 === 0 ? "border-r border-[#e5dfdb]" : ""
                }`}
                key={area.id}
              >
                <AreaCard
                  area={area}
                  mode={mode}
                  patient={patient}
                  returnToProfile={returnToProfile}
                />
              </div>
            ))}
          </div>
        </section>
      </div>

      <footer className="border-t border-[#e5dfdb] bg-white px-6 py-[15px] sm:px-8 sm:py-[17px]">
        <div className="mx-auto w-full max-w-[900px]">
          <button
            className="h-[62px] w-full rounded-[18px] border border-[#e5dfdb] bg-[#faf8f5] px-5 text-[16px] font-semibold text-[#918982] sm:h-[66px] sm:text-[17px]"
            disabled
            type="button"
          >
            Select an area to continue
          </button>
        </div>
      </footer>
    </main>
  );
}
