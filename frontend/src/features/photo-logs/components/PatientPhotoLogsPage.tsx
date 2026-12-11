"use client";

import Link from "next/link";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import type { ClinicalPatient } from "@/features/patients/data/clinical-patients";
import { PatientPhotoLogHeader } from "@/features/photo-logs/components/PatientPhotoLogHeader";
import type { PhotoLogAreaId } from "@/features/photo-logs/data/photo-log-creation";

export interface PatientPhotoLogListItem {
  id: string;
  dateLabel: string;
  day: string;
  month: string;
  time: string;
  clinicalPhotoCount: number;
  dermoscopePhotoCount: number;
  areas: PhotoLogAreaId[];
  note?: string;
}

function LogCard({
  index,
  log,
  patient,
}: {
  index: number;
  log: PatientPhotoLogListItem;
  patient: ClinicalPatient;
}) {
  return (
    <Link
      aria-label={`View photo log ${log.dateLabel}`}
      className="block rounded-[19px] outline-none focus-visible:ring-2 focus-visible:ring-[#c95708] focus-visible:ring-offset-2"
      href={`/doctor/patients/${patient.id}/logs/${log.id}`}
    >
      <article
        className={`grid grid-cols-[74px_minmax(0,1fr)_20px] items-start gap-[13px] rounded-[20px] border bg-white p-[13px] transition hover:border-[#d1c8c2] sm:grid-cols-[82px_minmax(0,1fr)_22px] sm:gap-[16px] sm:p-[16px] ${
          index === 0 ? "border-[#f6c6b0]" : "border-[#e5dfdb]"
        }`}
      >
        <span
          className={`flex h-[79px] w-[74px] flex-col items-center justify-center rounded-[17px] border sm:h-[82px] sm:w-[82px] ${
            index === 0
              ? "border-[#f5b69a] bg-[#fff0e8] text-[#d94b00]"
              : "border-[#e5dfdb] bg-[#faf8f5] text-[#211b17]"
          }`}
        >
          <span className="text-[27px] font-semibold leading-none sm:text-[29px]">
            {log.day}
          </span>
          <span className="mt-[5px] text-[11px] font-bold tracking-[0.08em] sm:text-[12px]">
            {log.month}
          </span>
        </span>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-[8px]">
            <h2 className="text-[15px] font-semibold leading-[1.35] text-[#211b17] sm:text-[17px]">
              {log.dateLabel}
            </h2>
            {index === 0 && (
              <span className="rounded-full bg-[#d94b00] px-[10px] py-[4px] text-[11px] font-semibold text-white">
                Latest
              </span>
            )}
          </div>
          <p className="mt-[3px] text-[13px] leading-[1.4] text-[#716a65] sm:text-[15px]">
            {log.time} · {log.clinicalPhotoCount} clinical ·{" "}
            {log.dermoscopePhotoCount} dermoscope
          </p>
          <ul
            aria-label="Capture areas"
            className="mt-[8px] flex flex-wrap gap-[6px]"
          >
            {log.areas.map((areaId) => (
              <li
                className="rounded-full border border-[#e5dfdb] bg-[#faf8f5] px-[10px] py-[4px] text-[11px] font-semibold text-[#625b56] sm:text-[12px]"
                key={areaId}
              >
                {areaId
                  .split("-")
                  .map((part) => part[0].toUpperCase() + part.slice(1))
                  .join(" ")}
              </li>
            ))}
          </ul>
          {/* FR-LOG-02: the list API has no note text; avoid an audited detail request per row. */}
          {log.note ? (
            <p className="mt-[9px] overflow-hidden text-[13px] leading-[1.5] text-[#716a65] sm:text-[15px]">
              {log.note}
            </p>
          ) : null}
        </div>
        <ClinicalIcon
          className="mt-[26px] size-[19px] text-[#8b827c] sm:mt-[29px] sm:size-[21px]"
          name="chevron"
        />
      </article>
    </Link>
  );
}

export default function PatientPhotoLogsPage({
  patient,
  logs,
  totalLogs,
  totalPhotos,
  hasMore,
  loadingMore,
  loadMoreError,
  onLoadMore,
}: {
  patient: ClinicalPatient;
  logs: PatientPhotoLogListItem[];
  totalLogs: number;
  totalPhotos: number;
  hasMore: boolean;
  loadingMore: boolean;
  loadMoreError: boolean;
  onLoadMore: () => void;
}) {
  return (
    <main className="min-h-screen bg-[#faf8f5]">
      <div className="mx-auto w-full max-w-[1080px] px-5 pb-10 pt-[22px] sm:px-8 sm:pt-[30px] lg:px-12 lg:pt-[38px]">
        <header className="mb-[20px] flex items-center justify-between gap-4 sm:mb-[24px]">
          <Link
            aria-label="Back to patient profile"
            className="flex size-[42px] shrink-0 items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[#625b56] transition hover:bg-[#f4f0ed] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
            href={`/doctor/patients/${patient.id}`}
          >
            <ClinicalIcon className="size-[20px]" name="back" />
          </Link>
          <h1 className="text-[20px] font-semibold text-[#625b56] sm:text-[23px]">
            Photo logs
          </h1>
          <span aria-hidden="true" className="size-[42px]" />
        </header>

        <PatientPhotoLogHeader patient={patient} />

        <div className="mb-[10px] mt-[24px] flex items-center justify-between gap-3 sm:mb-[13px] sm:mt-[30px]">
          <h2 className="text-[12px] font-bold tracking-[0.11em] text-[#827a74] sm:text-[13px]">
            ALL LOGS
          </h2>
          <p className="text-[13px] text-[#827a74] sm:text-[15px]">
            {totalLogs} logs · {totalPhotos} photos
          </p>
        </div>

        {logs.length ? (
          <section aria-label="Patient photo logs" className="space-y-[10px]">
            {logs.map((log, index) => (
              <LogCard
                index={index}
                key={log.id}
                log={log}
                patient={patient}
              />
            ))}
          </section>
        ) : (
          <p className="rounded-[20px] border border-[#e5dfdb] bg-white px-5 py-9 text-center text-[14px] text-[#716a65]">
            No photo logs are available for this patient.
          </p>
        )}
        {hasMore ? (
          <div className="mt-[14px] flex items-center justify-center gap-[10px]">
            <button
              className="inline-flex h-[40px] shrink-0 items-center gap-[7px] rounded-full border border-[#e5dfdb] bg-white px-[14px] text-[13px] font-semibold text-[#625b56] transition hover:border-[#d1c8c2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] disabled:cursor-not-allowed disabled:opacity-60 sm:px-[15px] sm:text-[14px]"
              disabled={loadingMore}
              onClick={onLoadMore}
              type="button"
            >
              {loadingMore ? "Loading..." : "Load more"}
            </button>
            {loadMoreError ? (
              <button
                className="text-[13px] font-semibold text-[#d94b00] underline underline-offset-2"
                disabled={loadingMore}
                onClick={onLoadMore}
                type="button"
              >
                Retry
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </main>
  );
}
