"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import useClinicalIdentity from "@/features/clinical-home/hooks/useClinicalIdentity";
import { ApiClientError } from "@/lib/api-client";
import {
  getPatient,
  type PatientDetail,
} from "@/features/patients/api/patients";
import { toClinicalPatient } from "@/features/photo-logs/data/clinical-patient";
import {
  getClinicalPatient,
  type ClinicalPatient,
} from "@/features/patients/data/clinical-patients";
import PhotoLogCreationPage from "@/features/photo-logs/components/PhotoLogCreationPage";
import PhotoLogDigitPickerPage from "@/features/photo-logs/components/PhotoLogDigitPickerPage";
import {
  getPhotoLogArea,
  getPhotoLogMode,
} from "@/features/photo-logs/data/photo-log-creation";
import PhotoLogCapturePage from "@/features/photo-logs/components/PhotoLogCapturePage";

export default function PhotoLogRoutePage({
  areaId,
  mode,
  patientId,
  returnTo,
  digit,
}: {
  areaId?: string;
  digit?: number;
  mode?: string;
  patientId?: string;
  returnTo?: string;
}) {
  const router = useRouter();
  useClinicalIdentity();
  const mockPatient = getClinicalPatient(patientId);
  const [patient, setPatient] = useState<ClinicalPatient | null>(
    mockPatient ?? null,
  );
  const [status, setStatus] = useState<
    "loading" | "ready" | "not-found" | "error"
  >(mockPatient ? "ready" : "loading");
  const [retry, setRetry] = useState(0);
  const area = areaId ? getPhotoLogArea(areaId) : undefined;
  const photoLogMode = getPhotoLogMode(mode);

  useEffect(() => {
    if (!patientId || mockPatient) {
      setPatient(mockPatient ?? null);
      setStatus("ready");
      return;
    }

    let active = true;
    setPatient(null);
    setStatus("loading");

    getPatient(patientId)
      .then((detail) => {
        if (!active) return;
        setPatient(toClinicalPatient(detail));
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
  }, [mockPatient, patientId, retry, router]);

  if (status === "loading") {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-6 py-10 text-center text-[14px] text-[#716a65]">
        Loading patient...
      </main>
    );
  }

  if (status === "not-found" || (areaId && !area)) {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-6 py-10 text-center text-[14px] text-[#716a65]">
        Patient or capture area not found.
      </main>
    );
  }

  if (status === "error") {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-6 py-10 text-center text-[14px] text-[#716a65]">
        Could not load this patient.{" "}
        <button onClick={() => setRetry((current) => current + 1)} type="button">
          Retry
        </button>
      </main>
    );
  }

  if (!patient) {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-6 py-10 text-center text-[14px] text-[#716a65]">
        Patient not found.
      </main>
    );
  }

  if (area) {
    if (digit !== undefined) {
      return (
        <PhotoLogCapturePage
          area={area}
          digit={digit}
          mode={photoLogMode}
          patient={patient}
          returnToProfile={returnTo === "profile"}
        />
      );
    }

    return (
      <PhotoLogDigitPickerPage
        area={area}
        mode={photoLogMode}
        patient={patient}
        returnToProfile={returnTo === "profile"}
      />
    );
  }

  return (
    <PhotoLogCreationPage
      initialMode={photoLogMode}
      patient={patient}
      returnToProfile={returnTo === "profile"}
    />
  );
}
