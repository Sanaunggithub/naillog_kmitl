"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiClientError } from "@/lib/api-client";
import { ClinicalIcon, type ClinicalIconName } from "@/features/clinical-home/components/ClinicalIcon";
import type { ClinicalPatient } from "@/features/patients/data/clinical-patients";
import {
  PatientPhotoLogHeader,
} from "@/features/photo-logs/components/PatientPhotoLogHeader";
import {
  PHOTO_LOG_AREAS,
  type PhotoLogMode,
} from "@/features/photo-logs/data/photo-log-creation";

export type PatientPhotoLogNoteView = {
  id: string;
  author: string;
  initials: string;
  role: string;
  time: string;
  text: string;
  /** e.g. "Edited 15:30 by Dr. Doctor A"; null when never edited. */
  edited?: string | null;
};

export type PatientPhotoLogDetailView = {
  id: string;
  patientId: string;
  dateLabel: string;
  time: string;
  clinician: string;
  clinicalPhotoCount: number;
  dermoscopePhotoCount: number;
  notes: PatientPhotoLogNoteView[];
};

export type PatientPhotoLogPhotoView = {
  areaId: (typeof PHOTO_LOG_AREAS)[number]["id"];
  mode: PhotoLogMode;
};

function NoteCard({
  note,
  onEdit,
  onDelete,
}: {
  note: PatientPhotoLogNoteView;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function close(event: MouseEvent | KeyboardEvent) {
      if (event instanceof KeyboardEvent) {
        if (event.key === "Escape") setMenuOpen(false);
        return;
      }
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    }
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menuOpen]);

  function choose(action: () => void) {
    setMenuOpen(false);
    action();
  }

  return (
    <article className="rounded-[18px] border border-[#e5dfdb] bg-white p-[14px] sm:p-[17px]">
      <header className="flex items-start gap-[10px]">
        <span className="flex size-[38px] shrink-0 items-center justify-center rounded-full bg-[#fde9e1] text-[11px] font-semibold text-[#d94b00]">
          {note.initials}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[14px] font-semibold text-[#211b17] sm:text-[15px]">
            {note.author}
          </h3>
          <p className="mt-[2px] text-[12px] text-[#827a74] sm:text-[13px]">
            {note.role} · {note.time}
            {note.edited && <span className="italic"> · {note.edited}</span>}
          </p>
        </div>
        <div className="relative" ref={menuRef}>
          <button
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            aria-label={`More options for note by ${note.author}`}
            className="flex size-[30px] items-center justify-center rounded-full text-[19px] font-semibold text-[#827a74] hover:bg-[#faf8f5]"
            onClick={() => setMenuOpen((open) => !open)}
            type="button"
          >
            ···
          </button>
          {menuOpen && (
            <div
              className="absolute right-0 top-[34px] z-10 w-[150px] overflow-hidden rounded-[13px] border border-[#e5dfdb] bg-white py-[4px] shadow-lg"
              role="menu"
            >
              <button
                className="block w-full px-[14px] py-[9px] text-left text-[13px] font-medium text-[#211b17] hover:bg-[#faf8f5]"
                onClick={() => choose(onEdit)}
                role="menuitem"
                type="button"
              >
                Edit note
              </button>
              <button
                className="block w-full px-[14px] py-[9px] text-left text-[13px] font-medium text-[#b42318] hover:bg-[#fef3f2]"
                onClick={() => choose(onDelete)}
                role="menuitem"
                type="button"
              >
                Delete note
              </button>
            </div>
          )}
        </div>
      </header>
      <p className="mt-[10px] whitespace-pre-wrap text-[14px] leading-[1.55] text-[#211b17] sm:text-[15px]">
        {note.text}
      </p>
    </article>
  );
}

function AreaCard({
  area,
  count,
  href,
}: {
  area: (typeof PHOTO_LOG_AREAS)[number];
  count: number;
  href: string;
}) {
  const icon: ClinicalIconName = area.anatomy === "hand" ? "hand" : "foot";

  return (
    <Link
      aria-label={`View ${area.label}, ${count} ${count === 1 ? "photo" : "photos"}`}
      className="group relative flex min-h-[185px] flex-col items-center justify-center rounded-[17px] border border-[#e5dfdb] bg-white px-4 py-[17px] text-center transition hover:bg-[#fffaf7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:min-h-[205px]"
      href={href}
    >
      <span className="absolute left-[13px] top-[13px] flex size-[31px] items-center justify-center rounded-full border border-[#e5dfdb] bg-[#faf8f5] text-[12px] font-semibold text-[#625b56]">
        {area.side}
      </span>
      <ClinicalIcon
        className={`mb-[10px] size-[28px] transition ${
          count > 0
            ? "text-[#d94b00]"
            : "text-[#827a74] group-hover:text-[#d94b00]"
        }`}
        name={icon}
      />
      <span className="text-[16px] font-semibold text-[#211b17] sm:text-[18px]">
        {area.label}
      </span>
      <span
        className={`mt-[8px] rounded-full px-[12px] py-[5px] text-[12px] font-semibold ${
          count > 0
            ? "bg-[#fff0e8] text-[#d94b00]"
            : "border border-dashed border-[#e5dfdb] bg-[#faf8f5] text-[#827a74]"
        }`}
      >
        {count > 0 ? `${count} ${count === 1 ? "photo" : "photos"}` : "No photos"}
      </span>
      <ClinicalIcon
        className="absolute right-[13px] top-[13px] size-[18px] text-[#8b827c] transition group-hover:translate-x-[2px]"
        name="chevron"
      />
    </Link>
  );
}

export default function PatientPhotoLogDetailPage({
  patient,
  log,
  initialMode,
  photos,
  onAddNote,
  onEditNote,
  onDeleteNote,
}: {
  patient: ClinicalPatient;
  log: PatientPhotoLogDetailView;
  initialMode: PhotoLogMode;
  photos: PatientPhotoLogPhotoView[];
  /** Saves a note and resolves with the log's notes as stored on the server. */
  onAddNote: (text: string) => Promise<PatientPhotoLogNoteView[]>;
  /** Edits a note (old text kept in version history) and resolves with the stored notes. */
  onEditNote: (noteId: string, text: string) => Promise<PatientPhotoLogNoteView[]>;
  /** Soft-deletes a note and resolves with the stored notes. */
  onDeleteNote: (noteId: string, reason?: string) => Promise<PatientPhotoLogNoteView[]>;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<PhotoLogMode>(initialMode);
  const [notes, setNotes] = useState(log.notes);
  // null: closed; { note: null }: adding; { note }: editing that note.
  const [noteDialog, setNoteDialog] = useState<{
    note: PatientPhotoLogNoteView | null;
  } | null>(null);
  const [noteText, setNoteText] = useState("");
  const [deletingNote, setDeletingNote] = useState<PatientPhotoLogNoteView | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [noteError, setNoteError] = useState("");
  const clinicalCount = log.clinicalPhotoCount;
  const dermoscopeCount = log.dermoscopePhotoCount;
  const editingNote = noteDialog?.note ?? null;
  const trimmedNote = noteText.trim();
  const noteUnchanged = editingNote !== null && trimmedNote === editingNote.text.trim();

  function openNoteDialog(note: PatientPhotoLogNoteView | null) {
    setNoteDialog({ note });
    setNoteText(note?.text ?? "");
    setNoteError("");
  }

  function closeNoteDialog() {
    if (savingNote) return;
    setNoteDialog(null);
    setNoteText("");
    setNoteError("");
  }

  function openDeleteDialog(note: PatientPhotoLogNoteView) {
    setDeletingNote(note);
    setDeleteReason("");
    setNoteError("");
  }

  function closeDeleteDialog() {
    if (savingNote) return;
    setDeletingNote(null);
    setDeleteReason("");
    setNoteError("");
  }

  /** Runs a note change; on failure keeps the dialog open with what was typed. */
  async function runNoteChange(
    change: () => Promise<PatientPhotoLogNoteView[]>,
    fallback: string,
  ) {
    setSavingNote(true);
    setNoteError("");
    try {
      setNotes(await change());
      return true;
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) {
        router.replace("/login");
        return false;
      }
      setNoteError(error instanceof Error && error.message ? error.message : fallback);
      return false;
    } finally {
      setSavingNote(false);
    }
  }

  async function saveNote() {
    if (!trimmedNote || savingNote || noteUnchanged) return;
    if (trimmedNote.length > 5000) {
      setNoteError("Notes can be up to 5,000 characters.");
      return;
    }
    const saved = await runNoteChange(
      () =>
        editingNote
          ? onEditNote(editingNote.id, trimmedNote)
          : onAddNote(trimmedNote),
      "Couldn't save the note. Please try again.",
    );
    if (saved) {
      setNoteDialog(null);
      setNoteText("");
    }
  }

  async function confirmDelete() {
    if (!deletingNote || savingNote) return;
    const reason = deleteReason.trim();
    const deleted = await runNoteChange(
      () => onDeleteNote(deletingNote.id, reason || undefined),
      "Couldn't delete the note. Please try again.",
    );
    if (deleted) {
      setDeletingNote(null);
      setDeleteReason("");
    }
  }

  return (
    <main className="min-h-screen bg-[#faf8f5]">
      <div className="mx-auto w-full max-w-[1080px] px-5 pb-10 pt-[22px] sm:px-8 sm:pt-[30px] lg:px-12 lg:pt-[38px]">
        <header className="mb-[20px] flex items-center justify-between gap-4 sm:mb-[24px]">
          <Link
            aria-label="Back to patient's photo logs"
            className="flex size-[42px] shrink-0 items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[#625b56] transition hover:bg-[#f4f0ed] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
            href={`/doctor/patients/${patient.id}/logs`}
          >
            <ClinicalIcon className="size-[20px]" name="back" />
          </Link>
          <h1 className="text-[20px] font-semibold text-[#625b56] sm:text-[23px]">
            Photo log
          </h1>
          <button
            aria-label="More photo log options"
            className="flex size-[42px] items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[20px] font-bold text-[#625b56] hover:bg-[#f4f0ed]"
            type="button"
          >
            ···
          </button>
        </header>

        <PatientPhotoLogHeader
          aside={
            <div className="hidden shrink-0 border-l border-[#e5dfdb] pl-[17px] text-right sm:block">
              <p className="text-[14px] font-semibold text-[#211b17]">
                {log.dateLabel}
              </p>
              <p className="mt-[3px] text-[13px] text-[#827a74]">
                {log.time} · by {log.clinician}
              </p>
            </div>
          }
          patient={patient}
        />
        <p className="mt-[8px] text-right text-[12px] text-[#827a74] sm:hidden">
          {log.dateLabel} · {log.time} · by {log.clinician}
        </p>

        <section className="mt-[25px] sm:mt-[32px]">
          <h2 className="text-[12px] font-bold tracking-[0.11em] text-[#827a74] sm:text-[13px]">
            IMAGING MODE
          </h2>
          <div
            aria-label="Imaging mode"
            className="mt-[10px] grid h-[66px] grid-cols-2 rounded-[20px] border border-[#e5dfdb] bg-white p-[5px] sm:h-[74px] sm:p-[6px]"
            role="group"
          >
            {[
              { id: "clinical" as const, label: "Clinical", count: clinicalCount },
              {
                id: "dermoscope" as const,
                label: "Dermoscope",
                count: dermoscopeCount,
              },
            ].map((option) => (
              <button
                aria-pressed={mode === option.id}
                className={`rounded-[15px] text-[14px] font-semibold transition sm:text-[16px] ${
                  mode === option.id
                    ? "bg-[#d94b00] text-white"
                    : "text-[#625b56] hover:bg-[#faf8f5]"
                }`}
                key={option.id}
                onClick={() => setMode(option.id)}
                type="button"
              >
                {option.label} {option.count}
              </button>
            ))}
          </div>
        </section>

        <section className="mt-[27px] sm:mt-[34px]">
          <h2 className="text-[12px] font-bold tracking-[0.11em] text-[#827a74] sm:text-[13px]">
            CAPTURE AREA
          </h2>
          <div className="mt-[11px] grid grid-cols-2 overflow-hidden rounded-[19px] border border-[#e5dfdb] bg-white sm:mt-[14px] lg:grid-cols-4">
            {PHOTO_LOG_AREAS.map((area) => {
              const count = photos.filter(
                (photo) =>
                  photo.areaId === area.id && photo.mode === mode,
              ).length;
              const href = `/doctor/patients/${patient.id}/logs/${log.id}/${area.id}?mode=${mode}`;

              return (
                <AreaCard
                  area={area}
                  count={count}
                  href={href}
                  key={area.id}
                />
              );
            })}
          </div>
        </section>

        <section className="mt-[29px] sm:mt-[37px]">
          <div className="mb-[12px] flex items-center justify-between gap-4">
            <h2 className="text-[12px] font-bold tracking-[0.11em] text-[#827a74] sm:text-[13px]">
              NOTES · {notes.length}
            </h2>
            <button
              className="inline-flex h-[43px] items-center gap-[7px] rounded-[13px] bg-[#d94b00] px-[15px] text-[13px] font-semibold text-white transition hover:bg-[#c94300] sm:h-[48px] sm:px-[17px] sm:text-[14px]"
              onClick={() => openNoteDialog(null)}
              type="button"
            >
              <ClinicalIcon className="size-[16px]" name="plus" />
              Add note
            </button>
          </div>
          <div className="space-y-[9px] sm:space-y-[11px]">
            {notes.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
                onDelete={() => openDeleteDialog(note)}
                onEdit={() => openNoteDialog(note)}
              />
            ))}
          </div>
        </section>
      </div>

      {noteDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-5 py-6">
          <section
            aria-labelledby="note-dialog-title"
            aria-modal="true"
            className="w-full max-w-[480px] rounded-[21px] bg-white p-[20px] text-[#211b17] shadow-2xl sm:p-[24px]"
            role="dialog"
          >
            <h2 className="text-[18px] font-semibold" id="note-dialog-title">
              {editingNote ? "Edit note" : "Add a note"}
            </h2>
            <p className="mt-[5px] text-[12px] leading-[1.5] text-[#827a74]">
              {editingNote
                ? "The previous text is kept in the note's history."
                : "Saved to this photo log with your name and role."}
            </p>
            <textarea
              aria-label="Note"
              autoFocus
              disabled={savingNote}
              maxLength={5000}
              className="mt-[14px] min-h-[118px] w-full resize-y rounded-[13px] border border-[#e5dfdb] p-[12px] text-[14px] outline-none focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15"
              onChange={(event) => setNoteText(event.target.value)}
              placeholder="Write a note about this visit..."
              value={noteText}
            />
            {noteError && (
              <p className="mt-[8px] text-[13px] text-[#b42318]" role="alert">
                {noteError}
              </p>
            )}
            <div className="mt-[12px] grid grid-cols-2 gap-[9px]">
              <button
                className="h-[44px] rounded-[13px] border border-[#e5dfdb] bg-[#faf8f5] text-[13px] font-semibold"
                disabled={savingNote}
                onClick={closeNoteDialog}
                type="button"
              >
                Cancel
              </button>
              <button
                className="h-[44px] rounded-[13px] bg-[#d94b00] text-[13px] font-semibold text-white disabled:opacity-50"
                disabled={!trimmedNote || noteUnchanged || savingNote}
                onClick={() => void saveNote()}
                type="button"
              >
                {savingNote ? "Saving..." : editingNote ? "Save changes" : "Add note"}
              </button>
            </div>
          </section>
        </div>
      )}

      {deletingNote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-5 py-6">
          <section
            aria-labelledby="delete-note-title"
            aria-modal="true"
            className="w-full max-w-[440px] rounded-[21px] bg-white p-[20px] text-[#211b17] shadow-2xl sm:p-[24px]"
            role="alertdialog"
          >
            <h2 className="text-[18px] font-semibold" id="delete-note-title">
              Delete this note?
            </h2>
            <p className="mt-[5px] text-[13px] leading-[1.5] text-[#625b56]">
              The note by {deletingNote.author} will be removed from this photo log. A
              hospital admin can restore it.
            </p>
            <label className="mt-[14px] block text-[12px] font-semibold text-[#625b56]" htmlFor="delete-note-reason">
              Reason (optional)
            </label>
            <input
              className="mt-[6px] h-[42px] w-full rounded-[12px] border border-[#e5dfdb] px-[12px] text-[14px] outline-none focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15"
              disabled={savingNote}
              id="delete-note-reason"
              maxLength={500}
              onChange={(event) => setDeleteReason(event.target.value)}
              value={deleteReason}
            />
            {noteError && (
              <p className="mt-[8px] text-[13px] text-[#b42318]" role="alert">
                {noteError}
              </p>
            )}
            <div className="mt-[14px] grid grid-cols-2 gap-[9px]">
              <button
                className="h-[44px] rounded-[13px] border border-[#e5dfdb] bg-[#faf8f5] text-[13px] font-semibold"
                disabled={savingNote}
                onClick={closeDeleteDialog}
                type="button"
              >
                Cancel
              </button>
              <button
                className="h-[44px] rounded-[13px] bg-[#b42318] text-[13px] font-semibold text-white disabled:opacity-50"
                disabled={savingNote}
                onClick={() => void confirmDelete()}
                type="button"
              >
                {savingNote ? "Deleting..." : "Delete note"}
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
