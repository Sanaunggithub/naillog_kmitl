"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import PatientProfilePage from "@/features/patients/components/PatientProfilePage";
import useClinicalIdentity from "@/features/clinical-home/hooks/useClinicalIdentity";
import { ApiClientError } from "@/lib/api-client";
import { getPatient, type PatientDetail } from "@/features/patients/api/patients";
import type { ClinicalPatient } from "@/features/patients/data/clinical-patients";
import type { ClinicalPatientProfile } from "@/features/patients/data/clinical-patient-profiles";
import { nationalityLabel } from "@/features/patients/data/nationalities";

function formatDate(value: string | null, locale = "en-US") {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Bangkok",
  }).format(date);
}

function toProfileData(detail: PatientDetail) {
  const name = [detail.firstName, detail.lastName].filter(Boolean).join(" ");
  const patient: ClinicalPatient = {
    id: detail.id,
    name,
    initials: `${Array.from(detail.firstName)[0] ?? ""}${Array.from(detail.lastName)[0] ?? ""}`.toLocaleUpperCase(),
    hospitalNumber: detail.patientHn,
    lastVisit: formatDate(detail.lastVisit),
    tags: [],
    photoUrl: detail.photoUrl,
    consentStatus: detail.consentStatus,
  };
  const profile: ClinicalPatientProfile = {
    gender: detail.gender ?? "—",
    dateOfBirth: formatDate(detail.dateOfBirth, "en-GB"),
    nationality: nationalityLabel(detail.nationality),
    mobilePhone: detail.mobilePhone ?? "—",
    emailAddress: detail.email ?? "—",
    diagnosis: detail.diagnosisLabel ?? "No diagnosis recorded",
  };

  return { patient, profile };
}

export default function PatientProfileRoute() {
  const { patientId } = useParams<{ patientId: string }>();
  const router = useRouter();
  const { snapshot: identitySnapshot } = useClinicalIdentity();
  const [detail, setDetail] = useState<PatientDetail | null>(null);
  const [status, setStatus] = useState<
    "loading" | "ready" | "not-found" | "error"
  >("loading");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setStatus("loading");
    setDetail(null);

    getPatient(patientId)
      .then((result) => {
        if (!active) return;
        setDetail(result);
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

  if (status === "loading") {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-6 py-10 text-center text-[14px] text-[#716a65]">
        Loading patient...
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

  if (!detail) {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-6 py-10 text-center text-[14px] text-[#716a65]">
        Could not load this patient.{" "}
        <button onClick={() => setRetry((current) => current + 1)} type="button">
          Retry
        </button>
      </main>
    );
  }

  const { patient, profile } = toProfileData(detail);
  const identity =
    identitySnapshot.status === "ready" ? identitySnapshot.identity : null;
  return (
    <PatientProfilePage
      currentHospitalName={identity?.hospital?.name ?? null}
      currentUser={identity?.user ?? null}
      key={detail.id}
      patient={patient}
      patientRecord={detail}
      patientTags={detail.tags}
      profile={profile}
      stats={{
        logCount: detail.logCount,
        photoCount: detail.photoCount,
        lastVisit: formatDate(detail.lastVisit),
      }}
    />
  );
}
