"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import useClinicalIdentity from "@/features/clinical-home/hooks/useClinicalIdentity";
import { getPatient } from "@/features/patients/api/patients";
import type { ClinicalPatient } from "@/features/patients/data/clinical-patients";
import { ApiClientError } from "@/lib/api-client";
import {
  createPhotoLogNote,
  deletePhotoLogNote,
  getPatientPhotoGallery,
  getPhotoLog,
  type PhotoLogApiArea,
  updatePhotoLogNote,
} from "@/features/photo-logs/api/photo-logs";
import PatientPhotoLogDetailPage, {
  type PatientPhotoLogDetailView,
  type PatientPhotoLogNoteView,
  type PatientPhotoLogPhotoView,
} from "@/features/photo-logs/components/PatientPhotoLogDetailPage";
import { toClinicalPatient } from "@/features/photo-logs/data/clinical-patient";
import {
  getPhotoLogMode,
  type PhotoLogAreaId,
} from "@/features/photo-logs/data/photo-log-creation";

const API_TO_UI_AREA: Record<PhotoLogApiArea, PhotoLogAreaId> = {
  left_hand: "left-hand",
  right_hand: "right-hand",
  left_foot: "left-foot",
  right_foot: "right-foot",
};

function formatDateTime(value: string) {
  const date = new Date(value);
  return {
    dateLabel: new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Bangkok",
    }).format(date),
    time: new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Bangkok",
    }).format(date),
  };
}

function formatRole(role: string) {
  switch (role) {
    case "doctor":
      return "Doctor";
    case "hospital_staff":
      return "Hospital staff";
    case "hospital_admin":
      return "Hospital admin";
    default:
      return role;
  }
}

function initials(firstName: string, lastName: string) {
  return `${Array.from(firstName.trim())[0] ?? ""}${
    Array.from(lastName.trim())[0] ?? ""
  }`.toLocaleUpperCase();
}

function toDetailView(
  detail: Awaited<ReturnType<typeof getPhotoLog>>,
): PatientPhotoLogDetailView {
  return {
    id: detail.id,
    patientId: detail.patientId,
    ...formatDateTime(detail.capturedAt),
    clinician: [detail.capturedBy.firstName, detail.capturedBy.lastName]
      .filter(Boolean)
      .join(" "),
    clinicalPhotoCount: detail.clinicalPhotoCount,
    dermoscopePhotoCount: detail.dermoscopePhotoCount,
    notes: toNoteViews(detail.notes),
  };
}

function toNoteViews(
  notes: Awaited<ReturnType<typeof getPhotoLog>>["notes"],
): PatientPhotoLogNoteView[] {
  return notes.map((note) => ({
    id: note.id,
    author: fullName(note.author),
    initials: initials(note.author.firstName, note.author.lastName),
    role: formatRole(note.role),
    time: formatDateTime(note.createdAt).time,
    text: note.text,
    edited:
      note.editedAt && note.editedBy
        ? `Edited ${formatDateTime(note.editedAt).time} by ${fullName(note.editedBy)}`
        : null,
  }));
}

function fullName(person: {
  title?: string | null;
  firstName: string;
  lastName: string;
}) {
  return [person.title?.trim(), person.firstName, person.lastName]
    .filter(Boolean)
    .join(" ");
}

async function reloadNotes(logId: string) {
  return toNoteViews((await getPhotoLog(logId)).notes);
}

/** Saves the note, then reloads the log so notes show the server's author and time. */
async function addNote(logId: string, text: string) {
  await createPhotoLogNote(logId, text);
  return reloadNotes(logId);
}

async function editNote(logId: string, noteId: string, text: string) {
  await updatePhotoLogNote(noteId, text);
  return reloadNotes(logId);
}

async function deleteNote(logId: string, noteId: string, reason?: string) {
  await deletePhotoLogNote(noteId, reason);
  return reloadNotes(logId);
}

function toLogPhotos(
  groups: Awaited<ReturnType<typeof getPatientPhotoGallery>>["groups"],
  logId: string,
): PatientPhotoLogPhotoView[] {
  return groups
    .filter((group) => group.photoLogId === logId)
    .flatMap((group) =>
      group.photos.map((photo) => ({
        areaId: API_TO_UI_AREA[photo.area],
        mode: photo.mode,
      })),
    );
}

type PageStatus = "loading" | "ready" | "not-found" | "error";

export default function PatientPhotoLogDetailRoute({
  patientId,
  logId,
  initialMode,
}: {
  patientId: string;
  logId: string;
  initialMode?: string;
}) {
  const router = useRouter();
  useClinicalIdentity();
  const [patient, setPatient] = useState<ClinicalPatient | null>(null);
  const [log, setLog] = useState<PatientPhotoLogDetailView | null>(null);
  const [photos, setPhotos] = useState<PatientPhotoLogPhotoView[]>([]);
  const [status, setStatus] = useState<PageStatus>("loading");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setStatus("loading");
    setPatient(null);
    setLog(null);
    setPhotos([]);

    async function load() {
      const [patientDetail, logDetail] = await Promise.all([
        getPatient(patientId),
        getPhotoLog(logId),
      ]);

      if (!active) return;
      if (logDetail.patientId !== patientId) {
        setStatus("not-found");
        return;
      }

      const gallery = await getPatientPhotoGallery(patientId);
      if (!active) return;

      setPatient(toClinicalPatient(patientDetail));
      setLog(toDetailView(logDetail));
      setPhotos(toLogPhotos(gallery.groups, logId));
      setStatus("ready");
    }

    load().catch((error: unknown) => {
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
  }, [patientId, logId, retry, router]);

  if (status === "loading") {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-6 py-10 text-center text-[14px] text-[#716a65]">
        Loading photo log...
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

  if (status === "error" || !patient || !log) {
    return (
      <main className="min-h-screen bg-[#faf8f5] px-6 py-10 text-center text-[14px] text-[#716a65]">
        Could not load this photo log.{" "}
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
    <PatientPhotoLogDetailPage
      initialMode={getPhotoLogMode(initialMode)}
      key={log.id}
      log={log}
      onAddNote={(text) => addNote(log.id, text)}
      onDeleteNote={(noteId, reason) => deleteNote(log.id, noteId, reason)}
      onEditNote={(noteId, text) => editNote(log.id, noteId, text)}
      patient={patient}
      photos={photos}
    />
  );
}
