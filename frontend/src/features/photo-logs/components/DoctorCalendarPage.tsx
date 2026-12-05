"use client";

import { useState } from "react";
import ClinicalBottomNavigation from "@/features/clinical-home/components/ClinicalBottomNavigation";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import {
  PHOTO_LOG_CALENDAR_ENTRIES,
  PHOTO_LOG_FILTERS,
  type PhotoLogTagId,
} from "@/features/photo-logs/data/photo-log-calendar";

const YEAR = 2026;
const MONTH_INDEX = 8;
const MONTH_LABEL = "September 2026";
const INITIAL_SELECTED_DATE = "2026-09-03";
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

const DAYS_WITH_LOGS = new Set(
  PHOTO_LOG_CALENDAR_ENTRIES.map((entry) => entry.date),
);

const MONTH_DAYS = Array.from(
  { length: new Date(Date.UTC(YEAR, MONTH_INDEX + 1, 0)).getUTCDate() },
  (_, index) => index + 1,
);
const CALENDAR_CELLS: (number | null)[] = [
  ...Array.from(
    { length: new Date(Date.UTC(YEAR, MONTH_INDEX, 1)).getUTCDay() },
    () => null,
  ),
  ...MONTH_DAYS,
];
while (CALENDAR_CELLS.length % 7 !== 0) CALENDAR_CELLS.push(null);

const TAG_STYLES: Record<
  PhotoLogTagId,
  { label: string; dot: string; badge: string }
> = {
  "follow-up-dec": {
    label: "Follow-up Dec",
    dot: "bg-[#e77528]",
    badge: "bg-[#fde7d5] text-[#98410d]",
  },
  "teaching-case": {
    label: "Teaching case",
    dot: "bg-[#4b86d5]",
    badge: "bg-[#e5efff] text-[#315d98]",
  },
  "on-terbinafine": {
    label: "On terbinafine",
    dot: "bg-[#399653]",
    badge: "bg-[#dff4e3] text-[#28673b]",
  },
};

function getDateKey(day: number) {
  return `${YEAR}-${String(MONTH_INDEX + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function formatSelectedDate(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function PhotoLogCard({
  hospitalNumber,
  patientName,
  tags,
  time,
}: {
  hospitalNumber: string;
  patientName: string;
  tags: PhotoLogTagId[];
  time: string;
}) {
  return (
    <article className="flex items-center gap-[16px] rounded-[19px] border border-[#e5dfdb] bg-white p-[14px] sm:gap-[17px] sm:p-[16px]">
      <span className="flex size-[62px] shrink-0 items-center justify-center rounded-[16px] bg-[#fde2d7] text-[#d94b00]">
        <ClinicalIcon className="size-[24px]" name="photo" />
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-[16px] font-semibold leading-[1.35] text-[#211b17] sm:text-[17px]">
          {patientName}
        </h3>
        <p className="mt-[3px] text-[14px] leading-[1.35] text-[#716a65] sm:text-[15px]">
          {hospitalNumber} · {time}
        </p>
        <ul aria-label="Patient tags" className="mt-[8px] flex flex-wrap gap-[6px]">
          {tags.map((tagId) => (
            <li
              className={`inline-flex items-center gap-[6px] rounded-full px-[10px] py-[4px] text-[12px] font-semibold leading-[1.2] ${TAG_STYLES[tagId].badge}`}
              key={tagId}
            >
              <span
                aria-hidden="true"
                className={`size-[10px] rounded-full ${TAG_STYLES[tagId].dot}`}
              />
              {TAG_STYLES[tagId].label}
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

export default function DoctorCalendarPage() {
  const [selectedDate, setSelectedDate] = useState(INITIAL_SELECTED_DATE);
  const [activeFilter, setActiveFilter] = useState<"all" | PhotoLogTagId>(
    "all",
  );

  const selectedEntries = PHOTO_LOG_CALENDAR_ENTRIES.filter(
    (entry) => entry.date === selectedDate,
  );
  const visibleEntries =
    activeFilter === "all"
      ? selectedEntries
      : selectedEntries.filter((entry) => entry.tags.includes(activeFilter));

  return (
    <main className="min-h-screen bg-[#faf8f5] pb-[106px] sm:pb-[112px]">
      <div className="mx-auto w-full max-w-[1180px] px-6 pb-8 pt-[30px] sm:px-8 sm:pt-9 lg:px-12 lg:pt-[40px]">
        <header>
          <h1 className="text-[30px] font-semibold leading-[1.2] tracking-[-0.03em] text-[#211b17] sm:text-[34px]">
            Calendar
          </h1>
          <p className="mt-[6px] text-[15px] leading-[1.5] text-[#716a65] sm:text-[17px]">
            Tap a date to view photos logged that day
          </p>
        </header>

        <div className="mt-[27px] grid gap-[38px] lg:mt-[34px] lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-[52px]">
          <section aria-label="Calendar dates">
            <h2 className="text-[18px] font-semibold leading-[1.35] text-[#211b17] sm:text-[19px]">
              {MONTH_LABEL}
            </h2>
            <div
              aria-label={`${MONTH_LABEL} dates`}
              className="mt-[14px] grid grid-cols-7 gap-y-[7px] sm:mt-[17px] sm:gap-y-[8px]"
              role="group"
            >
              {WEEKDAYS.map((weekday, index) => (
                <div
                  aria-hidden="true"
                  className="flex h-[25px] items-center justify-center text-[12px] font-semibold text-[#918982] sm:h-[28px] sm:text-[13px]"
                  key={`${weekday}-${index}`}
                >
                  {weekday}
                </div>
              ))}
              {CALENDAR_CELLS.map((day, index) => {
                if (day === null) {
                  return <div aria-hidden="true" key={`empty-${index}`} />;
                }

                const dateKey = getDateKey(day);
                const isSelected = selectedDate === dateKey;
                const hasLogs = DAYS_WITH_LOGS.has(dateKey);

                return (
                  <div
                    className="flex aspect-square items-center justify-center"
                    key={dateKey}
                  >
                    <button
                      aria-label={`${formatSelectedDate(dateKey)}${hasLogs ? ", has photo logs" : ""}`}
                      aria-pressed={isSelected}
                      className={`relative flex size-full max-h-[70px] max-w-[70px] flex-col items-center justify-center rounded-full text-[16px] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:text-[17px] ${
                        isSelected
                          ? "bg-[#f45b0a] font-semibold text-white"
                          : "text-[#211b17] hover:bg-[#fde9e1]"
                      }`}
                      onClick={() => setSelectedDate(dateKey)}
                      type="button"
                    >
                      {day}
                      {hasLogs && (
                        <span
                          aria-hidden="true"
                          className={`absolute bottom-[9px] size-[5px] rounded-full ${
                            isSelected ? "bg-white" : "bg-[#f45b0a]"
                          }`}
                        />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          <section aria-labelledby="selected-day-heading" className="min-w-0">
            <h2
              className="text-[18px] font-semibold leading-[1.35] text-[#211b17] sm:text-[19px]"
              id="selected-day-heading"
            >
              Logged — {formatSelectedDate(selectedDate)}
            </h2>

            <div
              aria-label="Filter photo logs by tag"
              className="mt-[14px] flex gap-[8px] overflow-x-auto pb-[3px] sm:mt-[16px] sm:gap-[9px]"
              role="group"
            >
              {PHOTO_LOG_FILTERS.map((filter) => {
                const isActive = activeFilter === filter.id;
                const tagStyle =
                  filter.id === "all" ? undefined : TAG_STYLES[filter.id];

                return (
                  <button
                    aria-pressed={isActive}
                    className={`inline-flex h-[42px] shrink-0 items-center gap-[8px] rounded-full border px-[15px] text-[14px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:h-[44px] sm:px-[17px] sm:text-[15px] ${
                      isActive
                        ? "border-[#211b17] bg-[#211b17] text-white"
                        : "border-[#e5dfdb] bg-white text-[#625b56] hover:border-[#d1c8c2]"
                    }`}
                    key={filter.id}
                    onClick={() => setActiveFilter(filter.id)}
                    type="button"
                  >
                    {tagStyle && (
                      <span
                        aria-hidden="true"
                        className={`size-[11px] rounded-full ${tagStyle.dot}`}
                      />
                    )}
                    {filter.label}
                  </button>
                );
              })}
            </div>

            <div aria-live="polite" className="mt-[18px] space-y-[10px]">
              {visibleEntries.length > 0 ? (
                visibleEntries.map((entry) => (
                  <PhotoLogCard
                    hospitalNumber={entry.hospitalNumber}
                    key={entry.id}
                    patientName={entry.patientName}
                    tags={entry.tags}
                    time={entry.time}
                  />
                ))
              ) : (
                <p className="rounded-[19px] border border-[#e5dfdb] bg-white px-5 py-6 text-[14px] leading-[1.5] text-[#716a65]">
                  {selectedEntries.length === 0
                    ? "No photo logs for this date."
                    : "No photo logs match this tag on the selected date."}
                </p>
              )}
            </div>
          </section>
        </div>
      </div>

      <ClinicalBottomNavigation active="calendar" />
    </main>
  );
}
