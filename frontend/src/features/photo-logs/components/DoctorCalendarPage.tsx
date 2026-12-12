"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ApiClientError } from "@/lib/api-client";
import {
  getPatientTags,
  type PatientTag,
} from "@/features/patients/api/patients";
import { PATIENT_TAG_PRESENTATION } from "@/features/patients/data/patient-tag-presentation";
import ClinicalBottomNavigation from "@/features/clinical-home/components/ClinicalBottomNavigation";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import useClinicalIdentity from "@/features/clinical-home/hooks/useClinicalIdentity";
import {
  getCalendarDay,
  getCalendarMonth,
  type CalendarDayLog,
  type CalendarDayResponse,
  type CalendarMonthResponse,
} from "@/features/photo-logs/api/photo-logs";

const DEFAULT_TIME_ZONE = "Asia/Bangkok";
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const FILTER_BUTTON_CLASS =
  "inline-flex h-[42px] shrink-0 items-center gap-[8px] rounded-full border px-[15px] text-[14px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:h-[44px] sm:px-[17px] sm:text-[15px]";
const RETRY_BUTTON_CLASS =
  "mt-3 text-[14px] font-semibold text-[#d94b00] underline";

type RequestStatus = "loading" | "success" | "error";
type MonthResult = {
  queryMonth: string;
  queryTagId: string | null;
  response: CalendarMonthResponse;
};
type DayResult = {
  queryDate: string;
  queryTagId: string | null;
  response: CalendarDayResponse;
};

function getDateKeyInTimeZone(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((value) => value.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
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

function formatMonth(monthKey: string) {
  const [year, month] = monthKey.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

function getCalendarCells(monthKey: string): (number | null)[] {
  const [year, month] = monthKey.split("-").map(Number);
  const monthIndex = month - 1;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: (number | null)[] = [
    ...Array.from(
      { length: new Date(Date.UTC(year, monthIndex, 1)).getUTCDay() },
      () => null,
    ),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function getMonthDayCount(monthKey: string) {
  const [year, month] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function getPreviousOrNextMonth(monthKey: string, offset: number) {
  const [year, month] = monthKey.split("-").map(Number);
  const shiftedMonth = new Date(Date.UTC(year, month - 1 + offset, 1));
  return `${shiftedMonth.getUTCFullYear()}-${String(
    shiftedMonth.getUTCMonth() + 1,
  ).padStart(2, "0")}`;
}

function formatLogTime(capturedAt: string, timeZone: string) {
  if (typeof capturedAt !== "string" || !capturedAt.trim()) {
    return "Time unavailable";
  }
  const date = new Date(capturedAt);
  if (Number.isNaN(date.getTime())) return "Time unavailable";
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(date);
}

function getRequestErrorMessage(error: unknown, fallback: string) {
  return error instanceof ApiClientError && error.message.trim()
    ? error.message
    : fallback;
}

function PhotoLogCard({
  entry,
  timeZone,
  activeTag,
}: {
  entry: CalendarDayLog;
  timeZone: string;
  activeTag?: PatientTag;
}) {
  const tagStyle = activeTag
    ? PATIENT_TAG_PRESENTATION[activeTag.color]
    : undefined;
  const patientName = entry.patient.name || "Name unavailable";
  const hospitalNumber = entry.patient.patientHn || "HN unavailable";
  const capturedByName = entry.capturedBy.name || "User unavailable";
  const photoCount = Number.isFinite(entry.photoCount)
    ? `${entry.photoCount} ${entry.photoCount === 1 ? "photo" : "photos"}`
    : "";

  return (
    <Link
      className="block rounded-[19px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
      href={`/doctor/patients/${encodeURIComponent(entry.patient.id)}/logs/${encodeURIComponent(entry.id)}`}
      prefetch={false}
    >
      <article className="flex items-center gap-[16px] rounded-[19px] border border-[#e5dfdb] bg-white p-[14px] sm:gap-[17px] sm:p-[16px]">
        <span className="flex size-[62px] shrink-0 items-center justify-center rounded-[16px] bg-[#fde2d7] text-[#d94b00]">
          <ClinicalIcon className="size-[24px]" name="photo" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[16px] font-semibold leading-[1.35] text-[#211b17] sm:text-[17px]">
            {patientName}
          </h3>
          <p className="mt-[3px] text-[14px] leading-[1.35] text-[#716a65] sm:text-[15px]">
            {hospitalNumber} · {formatLogTime(entry.capturedAt, timeZone)} ·{" "}
            {capturedByName}
            {photoCount ? ` · ${photoCount}` : ""}
          </p>
          {activeTag && tagStyle && (
            <ul
              aria-label="Patient tags"
              className="mt-[8px] flex flex-wrap gap-[6px]"
            >
              <li
                className={`inline-flex items-center gap-[6px] rounded-full px-[10px] py-[4px] text-[12px] font-semibold leading-[1.2] ${tagStyle.badge}`}
              >
                <span
                  aria-hidden="true"
                  className={`size-[10px] rounded-full ${tagStyle.dot}`}
                />
                {activeTag.tagName}
              </li>
            </ul>
          )}
        </div>
      </article>
    </Link>
  );
}

export default function DoctorCalendarPage() {
  const router = useRouter();
  useClinicalIdentity();

  const [initialToday] = useState(() =>
    getDateKeyInTimeZone(new Date(), DEFAULT_TIME_ZONE),
  );
  const [timeZone, setTimeZone] = useState(DEFAULT_TIME_ZONE);
  const [timeZoneReady, setTimeZoneReady] = useState(false);
  const [currentMonth, setCurrentMonth] = useState(initialToday.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState(initialToday);
  const [activeTagId, setActiveTagId] = useState<string | null>(null);
  const [tags, setTags] = useState<PatientTag[]>([]);
  const [tagStatus, setTagStatus] = useState<RequestStatus>("loading");
  const [tagError, setTagError] = useState("");
  const [tagRetry, setTagRetry] = useState(0);
  const [monthResult, setMonthResult] = useState<MonthResult | null>(null);
  const [monthStatus, setMonthStatus] = useState<RequestStatus>("loading");
  const [monthError, setMonthError] = useState("");
  const [monthRetry, setMonthRetry] = useState(0);
  const [dayResult, setDayResult] = useState<DayResult | null>(null);
  const [dayStatus, setDayStatus] = useState<RequestStatus>("loading");
  const [dayError, setDayError] = useState("");
  const [dayRetry, setDayRetry] = useState(0);
  const [dayTagId, setDayTagId] = useState<string | null>(null);
  const hasResolvedTimeZone = useRef(false);
  const hasInteracted = useRef(false);
  const monthRequestId = useRef(0);
  const dayRequestId = useRef(0);

  const calendarCells = getCalendarCells(currentMonth);
  const monthLabel = formatMonth(currentMonth);
  const todayDate = getDateKeyInTimeZone(new Date(), timeZone);
  const selectedTag = tags.find((tag) => tag.id === activeTagId);
  const monthQueryTagId = activeTagId;
  const matchingMonthResult =
    monthResult?.queryMonth === currentMonth &&
    monthResult.queryTagId === monthQueryTagId
      ? monthResult.response
      : null;
  const daysWithLogs = new Set(
    matchingMonthResult?.dates.map((entry) => entry.date) ?? [],
  );
  const matchingDayResult =
    dayResult?.queryDate === selectedDate &&
    dayResult.queryTagId === activeTagId
      ? dayResult.response
      : null;
  // Chip reflects the active filter; day API does not return per-patient tags.
  const cardTag =
    activeTagId !== null && dayTagId === activeTagId ? selectedTag : undefined;

  const resolveTimeZone = useCallback((candidate: string) => {
    const resolvedTimeZone = candidate || DEFAULT_TIME_ZONE;
    setTimeZone(resolvedTimeZone);
    if (hasResolvedTimeZone.current) return;

    hasResolvedTimeZone.current = true;
    setTimeZoneReady(true);
    if (!hasInteracted.current) {
      const serverToday = getDateKeyInTimeZone(new Date(), resolvedTimeZone);
      setCurrentMonth(serverToday.slice(0, 7));
      setSelectedDate(serverToday);
    }
  }, []);

  useEffect(() => {
    let active = true;
    setTagStatus("loading");
    setTagError("");

    getPatientTags()
      .then((response) => {
        if (!active) return;
        setTags(response);
        setActiveTagId((current) =>
          current && response.some((tag) => tag.id === current) ? current : null,
        );
        setTagStatus("success");
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiClientError && error.status === 401) {
          router.replace("/login");
          return;
        }
        setTagError(getRequestErrorMessage(error, "Could not load tags."));
        setTagStatus("error");
      });

    return () => {
      active = false;
    };
  }, [router, tagRetry]);

  useEffect(() => {
    let active = true;
    const requestId = ++monthRequestId.current;
    setMonthStatus("loading");
    setMonthError("");

    getCalendarMonth({
      month: currentMonth,
      tagIds: activeTagId ? [activeTagId] : undefined,
    })
      .then((response) => {
        if (!active || requestId !== monthRequestId.current) return;
        setMonthResult({
          queryMonth: currentMonth,
          queryTagId: activeTagId,
          response,
        });
        setMonthStatus("success");
        resolveTimeZone(response.timeZone);
      })
      .catch((error: unknown) => {
        if (!active || requestId !== monthRequestId.current) return;
        if (error instanceof ApiClientError && error.status === 401) {
          router.replace("/login");
          setMonthStatus("error");
          return;
        }
        setMonthError(
          getRequestErrorMessage(error, "Could not load this month."),
        );
        setMonthStatus("error");
      });

    return () => {
      active = false;
    };
  }, [activeTagId, currentMonth, monthRetry, resolveTimeZone, router]);

  useEffect(() => {
    let active = true;
    const requestId = ++dayRequestId.current;
    setDayStatus("loading");
    setDayError("");
    setDayTagId(null);

    getCalendarDay({
      date: selectedDate,
      tagIds: activeTagId ? [activeTagId] : undefined,
    })
      .then((response) => {
        if (!active || requestId !== dayRequestId.current) return;
        setDayResult({
          queryDate: selectedDate,
          queryTagId: activeTagId,
          response,
        });
        setDayTagId(activeTagId);
        resolveTimeZone(response.timeZone);
        setDayStatus("success");
      })
      .catch((error: unknown) => {
        if (!active || requestId !== dayRequestId.current) return;
        if (error instanceof ApiClientError && error.status === 401) {
          router.replace("/login");
          setDayStatus("error");
          return;
        }
        setDayError(
          getRequestErrorMessage(error, "Could not load photo logs for this day."),
        );
        setDayStatus("error");
      });

    return () => {
      active = false;
    };
  }, [activeTagId, dayRetry, resolveTimeZone, router, selectedDate]);

  function navigateMonth(offset: number) {
    hasInteracted.current = true;
    monthRequestId.current += 1;
    dayRequestId.current += 1;
    const nextMonth = getPreviousOrNextMonth(currentMonth, offset);
    const selectedDay = Number(selectedDate.slice(-2));
    const nextDay = Math.min(selectedDay, getMonthDayCount(nextMonth));
    setDayTagId(null);
    setCurrentMonth(nextMonth);
    setSelectedDate(`${nextMonth}-${String(nextDay).padStart(2, "0")}`);
  }

  function selectDate(dateKey: string) {
    if (dateKey === selectedDate) return;
    hasInteracted.current = true;
    dayRequestId.current += 1;
    setDayTagId(null);
    setSelectedDate(dateKey);
  }

  function selectTag(tagId: string | null) {
    if (tagId === activeTagId) return;
    monthRequestId.current += 1;
    dayRequestId.current += 1;
    setDayTagId(null);
    setActiveTagId(tagId);
  }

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
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[18px] font-semibold leading-[1.35] text-[#211b17] sm:text-[19px]">
                {monthLabel}
              </h2>
              <div className="flex shrink-0 gap-[8px]">
                <button
                  aria-label="Previous month"
                  className="inline-flex size-[42px] items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[#625b56] transition hover:border-[#d1c8c2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:size-[44px]"
                  disabled={!timeZoneReady}
                  onClick={() => navigateMonth(-1)}
                  type="button"
                >
                  <ClinicalIcon
                    className="size-[18px] rotate-180"
                    name="chevron"
                  />
                </button>
                <button
                  aria-label="Next month"
                  className="inline-flex size-[42px] items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[#625b56] transition hover:border-[#d1c8c2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:size-[44px]"
                  disabled={!timeZoneReady}
                  onClick={() => navigateMonth(1)}
                  type="button"
                >
                  <ClinicalIcon className="size-[18px]" name="chevron" />
                </button>
              </div>
            </div>
            {monthStatus === "loading" && (
              <p
                aria-live="polite"
                className="mt-2 text-[13px] text-[#716a65]"
              >
                Loading calendar…
              </p>
            )}
            {monthStatus === "error" && (
              <div className="mt-2" role="alert">
                <p className="text-[13px] text-[#b42318]">{monthError}</p>
                <button
                  className={RETRY_BUTTON_CLASS}
                  onClick={() => {
                    monthRequestId.current += 1;
                    setMonthRetry((attempt) => attempt + 1);
                  }}
                  type="button"
                >
                  Retry
                </button>
              </div>
            )}
            <div
              aria-label={`${monthLabel} dates`}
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
              {calendarCells.map((day, index) => {
                if (day === null) {
                  return <div aria-hidden="true" key={`empty-${index}`} />;
                }

                const dateKey = `${currentMonth}-${String(day).padStart(2, "0")}`;
                const isSelected = selectedDate === dateKey;
                const isToday = todayDate === dateKey;
                const hasLogs = daysWithLogs.has(dateKey);

                return (
                  <div
                    className="flex aspect-square items-center justify-center"
                    key={dateKey}
                  >
                    <button
                      aria-label={`${formatSelectedDate(dateKey)}${isToday ? ", today" : ""}${hasLogs ? ", has photo logs" : ""}`}
                      aria-pressed={isSelected}
                      aria-current={isToday ? "date" : undefined}
                      className={`relative flex size-full max-h-[70px] max-w-[70px] flex-col items-center justify-center rounded-full text-[16px] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:text-[17px] ${
                        isSelected
                          ? `bg-[#f45b0a] font-semibold text-white ${
                              isToday
                                ? "ring-2 ring-[#f45b0a] ring-offset-2 ring-offset-[#faf8f5]"
                                : ""
                            }`
                          : isToday
                            ? "border-2 border-[#f45b0a] font-semibold text-[#d94b00] hover:bg-[#fde9e1]"
                            : "text-[#211b17] hover:bg-[#fde9e1]"
                      }`}
                      disabled={!timeZoneReady}
                      onClick={() => selectDate(dateKey)}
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
              <button
                aria-pressed={activeTagId === null}
                className={`${FILTER_BUTTON_CLASS} ${
                  activeTagId === null
                    ? "border-[#211b17] bg-[#211b17] text-white"
                    : "border-[#e5dfdb] bg-white text-[#625b56] hover:border-[#d1c8c2]"
                }`}
                onClick={() => selectTag(null)}
                type="button"
              >
                All
              </button>
              {tags.map((tag) => {
                const isActive = activeTagId === tag.id;
                const tagStyle = PATIENT_TAG_PRESENTATION[tag.color];
                return (
                  <button
                    aria-pressed={isActive}
                    className={`${FILTER_BUTTON_CLASS} ${
                      isActive
                        ? "border-[#211b17] bg-[#211b17] text-white"
                        : "border-[#e5dfdb] bg-white text-[#625b56] hover:border-[#d1c8c2]"
                    }`}
                    key={tag.id}
                    onClick={() => selectTag(tag.id)}
                    type="button"
                  >
                    <span
                      aria-hidden="true"
                      className={`size-[11px] rounded-full ${tagStyle.dot}`}
                    />
                    {tag.tagName}
                  </button>
                );
              })}
              {tagStatus === "loading" && (
                <span
                  aria-live="polite"
                  className="self-center text-[12px] text-[#716a65]"
                >
                  Loading tags…
                </span>
              )}
              {tagStatus === "error" && (
                <span className="inline-flex shrink-0 items-center gap-[6px] self-center">
                  <span className="text-[12px] text-[#b42318]" role="alert">
                    {tagError}
                  </span>
                  <button
                    className="text-[12px] font-semibold text-[#d94b00] underline"
                    onClick={() => setTagRetry((attempt) => attempt + 1)}
                    type="button"
                  >
                    Retry
                  </button>
                </span>
              )}
            </div>

            <div aria-live="polite" className="mt-[18px] space-y-[10px]">
              {dayStatus === "loading" ? (
                <p className="rounded-[19px] border border-[#e5dfdb] bg-white px-5 py-6 text-[14px] leading-[1.5] text-[#716a65]">
                  Loading photo logs…
                </p>
              ) : dayStatus === "error" ? (
                <div
                  className="rounded-[19px] border border-[#e5dfdb] bg-white px-5 py-6"
                  role="alert"
                >
                  <p className="text-[14px] leading-[1.5] text-[#b42318]">
                    {dayError}
                  </p>
                  <button
                    className={RETRY_BUTTON_CLASS}
                    onClick={() => {
                      dayRequestId.current += 1;
                      setDayRetry((attempt) => attempt + 1);
                    }}
                    type="button"
                  >
                    Retry
                  </button>
                </div>
              ) : matchingDayResult && matchingDayResult.items.length > 0 ? (
                matchingDayResult.items.map((entry) => (
                  <PhotoLogCard
                    activeTag={cardTag}
                    entry={entry}
                    key={entry.id}
                    timeZone={matchingDayResult.timeZone || timeZone}
                  />
                ))
              ) : (
                <p className="rounded-[19px] border border-[#e5dfdb] bg-white px-5 py-6 text-[14px] leading-[1.5] text-[#716a65]">
                  No photo logs on this day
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
