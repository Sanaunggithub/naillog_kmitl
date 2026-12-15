"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import useClinicalIdentity from "@/features/clinical-home/hooks/useClinicalIdentity";
import { getPatient } from "@/features/patients/api/patients";
import type { ClinicalPatient } from "@/features/patients/data/clinical-patients";
import { ApiClientError } from "@/lib/api-client";
import {
  getPatientPhotoGallery,
  getPhotoLog,
} from "@/features/photo-logs/api/photo-logs";
import PatientPhotoGalleryPage from "@/features/photo-logs/components/PatientPhotoGalleryPage";
import { toClinicalPatient } from "@/features/photo-logs/data/clinical-patient";
import {
  mapPatientPhotoGallery,
  formatPhotoDateTime,
  type PatientPhotoGalleryLog,
  type PatientPhotoGalleryPhoto,
  toPhotoLogApiArea,
} from "@/features/photo-logs/data/patient-photo-gallery";
import {
  getPhotoLogArea,
  getPhotoLogMode,
} from "@/features/photo-logs/data/photo-log-creation";

type PageStatus = "loading" | "ready" | "not-found" | "error";

export default function PatientPhotoGalleryRoute({
  patientId,
  logId,
  areaId,
  digit,
  mode,
}: {
  patientId: string;
  logId: string;
  areaId: string;
  digit: number;
  mode?: string;
}) {
  const router = useRouter();
  useClinicalIdentity();
  const [patient, setPatient] = useState<ClinicalPatient | null>(null);
  const [currentLog, setCurrentLog] = useState<PatientPhotoGalleryLog | null>(
    null,
  );
  const [photos, setPhotos] = useState<PatientPhotoGalleryPhoto[]>([]);
  const [status, setStatus] = useState<PageStatus>("loading");
  const [retry, setRetry] = useState(0);
  const area = getPhotoLogArea(areaId);

  useEffect(() => {
    let active = true;
    if (!area) {
      setStatus("not-found");
      return;
    }

    setStatus("loading");
    setPatient(null);
    setCurrentLog(null);
    setPhotos([]);

    Promise.all([
      getPatient(patientId),
      getPhotoLog(logId),
      getPatientPhotoGallery(patientId, {
        area: toPhotoLogApiArea(area.id),
        digit,
      }),
    ])
      .then(([patientDetail, logDetail, response]) => {
        if (!active) return;
        if (logDetail.patientId !== patientId) {
          setStatus("not-found");
          return;
        }

        const gallery = mapPatientPhotoGallery(response);
        const timeZone = response.timeZone || "Asia/Bangkok";
        const log: PatientPhotoGalleryLog = {
          id: logDetail.id,
          capturedAt: logDetail.capturedAt,
          ...formatPhotoDateTime(logDetail.capturedAt, timeZone),
        };

        setPatient(toClinicalPatient(patientDetail));
        setCurrentLog(log);
        setPhotos(gallery.photos);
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
  }, [patientId, logId, area, digit, retry, router]);

  async function refreshPhoto(photoId: string) {
    if (!area) return null;
    try {
      const response = await getPatientPhotoGallery(patientId, {
        area: toPhotoLogApiArea(area.id),
        digit,
      });
      const refreshed = mapPatientPhotoGallery(response).photos.find(
        (photo) => photo.id === photoId,
      );
      if (refreshed) {
        setPhotos((current) =>
          current.map((photo) => (photo.id === photoId ? refreshed : photo)),
        );
      }
      return refreshed ?? null;
    } catch (error: unknown) {
      if (error instanceof ApiClientError && error.status === 401) {
        router.replace("/login");
      }
      throw error;
    }
  }

  if (!area || digit < 1 || digit > 5 || !Number.isInteger(digit)) {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-6 py-10 text-center text-[14px] text-[#716a65]">
        Photo area or digit not found.
      </main>
    );
  }

  if (status === "loading") {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-6 py-10 text-center text-[14px] text-[#716a65]">
        Loading photos...
      </main>
    );
  }

  if (status === "not-found") {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-6 py-10 text-center text-[14px] text-[#716a65]">
        Photo log not found in the current hospital.
      </main>
    );
  }

  if (status === "error" || !patient || !currentLog) {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-6 py-10 text-center text-[14px] text-[#716a65]">
        Could not load photos.{" "}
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
    <PatientPhotoGalleryPage
      areaId={area.id}
      currentLog={currentLog}
      digit={digit}
      initialMode={getPhotoLogMode(mode)}
      key={`${patient.id}:${logId}:${area.id}:${digit}`}
      logId={logId}
      patient={patient}
      photos={photos}
      onRefreshPhoto={refreshPhoto}
    />
  );
}
