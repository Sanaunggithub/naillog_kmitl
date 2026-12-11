"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import useClinicalIdentity from "@/features/clinical-home/hooks/useClinicalIdentity";
import { ApiClientError } from "@/lib/api-client";
import { getPatient } from "@/features/patients/api/patients";
import {
  usePhotoLogSession,
  type PhotoLogSessionPhoto,
} from "@/features/photo-logs/components/PhotoLogSessionProvider";
import {
  getClinicalPatient,
  type ClinicalPatient,
} from "@/features/patients/data/clinical-patients";
import { toClinicalPatient } from "@/features/photo-logs/data/clinical-patient";
import { getPhotoLogArea } from "@/features/photo-logs/data/photo-log-creation";

function getPhotoGroups(photos: PhotoLogSessionPhoto[]) {
  const groups = new Map<string, { label: string; count: number }>();

  photos.forEach((photo) => {
    const area = getPhotoLogArea(photo.areaId);
    if (!area) return;

    const modeLabel =
      photo.mode === "clinical" ? "Clinical" : "Dermoscope";
    const label = `${area.label} · Digit ${photo.digit} · ${modeLabel}`;
    const key = `${photo.areaId}-${photo.digit}-${photo.mode}`;
    const currentGroup = groups.get(key);

    groups.set(key, {
      label,
      count: (currentGroup?.count ?? 0) + 1,
    });
  });

  return [...groups.values()];
}

export default function PhotoLogSessionSavedPage({
  patientId,
}: {
  patientId: string;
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
  const { photos } = usePhotoLogSession();
  const groups = getPhotoGroups(photos);

  useEffect(() => {
    if (mockPatient) {
      setPatient(mockPatient);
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

  if (status === "not-found" || !patient) {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-6 py-10 text-center text-[14px] text-[#716a65]">
        Patient not found.
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col bg-[#faf8f5] px-5 pb-[18px] pt-[54px] sm:px-8 sm:pt-[72px]">
      <div className="mx-auto flex w-full max-w-[620px] flex-1 flex-col items-center">
        <span className="flex size-[68px] items-center justify-center rounded-full bg-[#ddf5e3] text-[#228044]">
          <ClinicalIcon className="size-[29px]" name="check" />
        </span>
        <h1 className="mt-[18px] text-center text-[21px] font-semibold leading-[1.25] text-[#211b17] sm:text-[24px]">
          {photos.length} photo{photos.length === 1 ? "" : "s"} saved
        </h1>
        <p className="mt-[7px] text-center text-[13px] text-[#716a65] sm:text-[14px]">
          Saved to patient record · {patient.name}
        </p>

        <section
          aria-label="Photo session summary"
          className="mt-[22px] w-full rounded-[17px] border border-[#e5dfdb] bg-white px-[13px] sm:mt-[26px] sm:px-[16px]"
        >
          {groups.length > 0 ? (
            <ul className="divide-y divide-[#eee9e5]">
              {groups.map((group) => (
                <li
                  className="flex min-h-[43px] items-center justify-between gap-4 py-[9px] text-[12px] sm:text-[13px]"
                  key={group.label}
                >
                  <span className="min-w-0 truncate text-[#716a65]">
                    {group.label}
                  </span>
                  <span className="shrink-0 font-semibold text-[#211b17]">
                    {group.count}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-5 text-center text-[13px] text-[#716a65]">
              No photos were added to this session.
            </p>
          )}
        </section>

        <p
          className="mt-[13px] w-full text-center text-[11px] leading-[1.5] text-[#827a74] sm:text-[12px]"
          role="note"
        >
          Photos are uploaded to this patient&apos;s record.
        </p>
      </div>

      <div className="mx-auto w-full max-w-[620px]">
        <p className="mb-[9px] text-center text-[11px] text-[#918982]">
          Returning to the previous page...
        </p>
        <button
          className="h-[50px] w-full rounded-[14px] bg-[#d94b00] text-[13px] font-semibold text-white shadow-[0_8px_16px_rgba(181,66,0,0.15)] transition hover:bg-[#c94300] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:h-[54px] sm:text-[14px]"
          onClick={() => router.back()}
          type="button"
        >
          Back now
        </button>
      </div>
    </main>
  );
}
