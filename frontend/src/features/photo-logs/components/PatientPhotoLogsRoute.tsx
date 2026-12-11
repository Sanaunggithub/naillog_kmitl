"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import useClinicalIdentity from "@/features/clinical-home/hooks/useClinicalIdentity";
import { getPatient } from "@/features/patients/api/patients";
import type { ClinicalPatient } from "@/features/patients/data/clinical-patients";
import { ApiClientError } from "@/lib/api-client";
import {
  getPatientPhotoLogs,
  type PhotoLogListItem,
} from "@/features/photo-logs/api/photo-logs";
import PatientPhotoLogsPage, {
  type PatientPhotoLogListItem,
} from "@/features/photo-logs/components/PatientPhotoLogsPage";
import { toClinicalPatient } from "@/features/photo-logs/data/clinical-patient";
import type { PhotoLogAreaId } from "@/features/photo-logs/data/photo-log-creation";

const API_TO_UI_AREA: Record<
  PhotoLogListItem["areas"][number],
  PhotoLogAreaId
> = {
  left_hand: "left-hand",
  right_hand: "right-hand",
  left_foot: "left-foot",
  right_foot: "right-foot",
};

function formatLogDate(value: string) {
  const date = new Date(value);
  const dateParts = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    timeZone: "Asia/Bangkok",
  }).formatToParts(date);
  const datePart = (type: "day" | "month") =>
    dateParts.find((part) => part.type === type)?.value ?? "";

  return {
    dateLabel: new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Bangkok",
    }).format(date),
    day: datePart("day"),
    month: datePart("month").toUpperCase(),
    time: new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Bangkok",
    }).format(date),
  };
}

function toListItem(item: PhotoLogListItem): PatientPhotoLogListItem {
  return {
    id: item.id,
    ...formatLogDate(item.capturedAt),
    clinicalPhotoCount: item.clinicalPhotoCount,
    dermoscopePhotoCount: item.dermoscopePhotoCount,
    areas: item.areas.map((area) => API_TO_UI_AREA[area]),
  };
}

type PageStatus = "loading" | "ready" | "not-found" | "error";

export default function PatientPhotoLogsRoute({
  patientId,
}: {
  patientId: string;
}) {
  const router = useRouter();
  useClinicalIdentity();
  const [patient, setPatient] = useState<ClinicalPatient | null>(null);
  const [logs, setLogs] = useState<PatientPhotoLogListItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [totals, setTotals] = useState<{
    totalLogs: number;
    totalPhotos: number;
  } | null>(null);
  const [status, setStatus] = useState<PageStatus>("loading");
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [retry, setRetry] = useState(0);
  const requestGeneration = useRef(0);
  const loadingMoreRequest = useRef(false);

  useEffect(() => {
    const generation = ++requestGeneration.current;
    let active = true;
    setStatus("loading");
    setPatient(null);
    setLogs([]);
    setNextCursor(null);
    setTotals(null);
    setLoadMoreError(false);
    setLoadingMore(false);
    loadingMoreRequest.current = false;

    Promise.all([
      getPatient(patientId),
      getPatientPhotoLogs(patientId, { limit: 30 }),
    ])
      .then(([patientDetail, response]) => {
        if (!active) return;
        setPatient(toClinicalPatient(patientDetail));
        setLogs(response.items.map(toListItem));
        setNextCursor(response.nextCursor);
        setTotals({
          totalLogs: response.totalLogs,
          totalPhotos: response.totalPhotos,
        });
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiClientError && error.status === 401) {
          router.replace("/login");
          return;
        }
        setStatus(
          error instanceof ApiClientError && error.status === 404
            ? "not-found"
            : "error",
        );
      });

    return () => {
      active = false;
    };
  }, [patientId, retry, router]);

  async function loadMore() {
    if (!nextCursor || loadingMoreRequest.current) return;
    loadingMoreRequest.current = true;
    const generation = requestGeneration.current;
    const cursor = nextCursor;
    setLoadingMore(true);
    setLoadMoreError(false);

    try {
      const response = await getPatientPhotoLogs(patientId, {
        limit: 30,
        cursor,
      });
      if (generation !== requestGeneration.current) return;
      setLogs((current) => {
        const existingIds = new Set(current.map((log) => log.id));
        return [
          ...current,
          ...response.items
            .filter((item) => !existingIds.has(item.id))
            .map(toListItem),
        ];
      });
      setNextCursor(response.nextCursor);
      setTotals({
        totalLogs: response.totalLogs,
        totalPhotos: response.totalPhotos,
      });
    } catch (error: unknown) {
      if (generation !== requestGeneration.current) return;
      if (error instanceof ApiClientError && error.status === 401) {
        router.replace("/login");
        return;
      }
      setLoadMoreError(true);
    } finally {
      if (generation === requestGeneration.current) {
        loadingMoreRequest.current = false;
        setLoadingMore(false);
      }
    }
  }

  if (status === "loading") {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-6 py-10 text-center text-[14px] text-[#716a65]">
        Loading photo logs...
      </main>
    );
  }

  if (status === "not-found") {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-6 py-10 text-center text-[14px] text-[#716a65]">
        Patient not found in the current hospital.
      </main>
    );
  }

  if (status === "error" || !patient || !totals) {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-6 py-10 text-center text-[14px] text-[#716a65]">
        Could not load this patient&apos;s photo logs.{" "}
        <button
          className="font-semibold text-[#d94b00] underline underline-offset-2"
          onClick={() => setRetry((current) => current + 1)}
          type="button"
        >
          Retry
        </button>
      </main>
    );
  }

  return (
    <PatientPhotoLogsPage
      hasMore={nextCursor !== null}
      loadMoreError={loadMoreError}
      loadingMore={loadingMore}
      logs={logs}
      onLoadMore={() => void loadMore()}
      patient={patient}
      totalLogs={totals.totalLogs}
      totalPhotos={totals.totalPhotos}
    />
  );
}
