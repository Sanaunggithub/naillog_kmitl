import { cleanup, configure, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ClinicalPatient } from "@/features/patients/data/clinical-patients";
import { PHOTO_LOG_AREAS } from "@/features/photo-logs/data/photo-log-creation";
import PatientPhotoLogDetailPage, {
  type PatientPhotoLogDetailView,
  type PatientPhotoLogNoteView,
} from "./PatientPhotoLogDetailPage";

// The full suite runs many files in parallel; allow slow re-renders there.
configure({ asyncUtilTimeout: 5000 });

const router = { replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const patient = {
  id: "p1",
  name: "Somchai Jaidee",
  initials: "SJ",
  hospitalNumber: "A-001",
  lastVisit: "12 Dec 2026",
  tags: [],
  photoUrl: null,
  consentStatus: "valid",
} as unknown as ClinicalPatient;

const log: PatientPhotoLogDetailView = {
  id: "log-1",
  patientId: "p1",
  dateLabel: "Sat, 12 Dec 2026",
  time: "15:13",
  clinician: "Doctor A",
  clinicalPhotoCount: 1,
  dermoscopePhotoCount: 0,
  notes: [],
};

const savedNote: PatientPhotoLogNoteView = {
  id: "note-1",
  author: "Dr. Doctor A",
  initials: "DA",
  role: "Doctor",
  time: "15:20",
  text: "Nail plate thickening on the left thumb.",
};

type NoteHandlers = {
  onAddNote?: (text: string) => Promise<PatientPhotoLogNoteView[]>;
  onEditNote?: (noteId: string, text: string) => Promise<PatientPhotoLogNoteView[]>;
  onDeleteNote?: (noteId: string, reason?: string) => Promise<PatientPhotoLogNoteView[]>;
};

function renderPage(
  onAddNote: NoteHandlers["onAddNote"] = vi.fn(),
  { onEditNote = vi.fn(), onDeleteNote = vi.fn(), notes = [] as PatientPhotoLogNoteView[] }: Omit<NoteHandlers, "onAddNote"> & { notes?: PatientPhotoLogNoteView[] } = {},
) {
  render(
    <PatientPhotoLogDetailPage
      initialMode="clinical"
      log={{ ...log, notes }}
      onAddNote={onAddNote!}
      onDeleteNote={onDeleteNote}
      onEditNote={onEditNote}
      patient={patient}
      photos={[]}
    />,
  );
}

function writeNote(text: string) {
  fireEvent.click(screen.getByRole("button", { name: /Add note/ }));
  fireEvent.change(screen.getByLabelText("Note"), { target: { value: text } });
  fireEvent.click(screen.getAllByRole("button", { name: "Add note" }).at(-1)!);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PatientPhotoLogDetailPage areas", () => {
  it("shows each area with its badge and correctly oriented decorative icon", () => {
    renderPage();

    for (const area of PHOTO_LOG_AREAS) {
      const card = screen.getByRole("link", { name: `View ${area.label}, 0 photos` });
      const icon = card.querySelector("svg");
      expect(card.textContent).toContain(area.side);
      expect(icon?.getAttribute("aria-hidden")).toBe("true");
      expect(icon?.style.transform).toBe(area.side === "L" ? "scaleX(-1)" : "");
    }
  });
});

describe("PatientPhotoLogDetailPage notes", () => {
  it("saves the note through the API and shows the stored note", async () => {
    const onAddNote = vi.fn().mockResolvedValue([savedNote]);
    renderPage(onAddNote);

    writeNote("  Nail plate thickening on the left thumb.  ");

    expect(onAddNote).toHaveBeenCalledWith("Nail plate thickening on the left thumb.");
    expect(await screen.findByText("Dr. Doctor A")).toBeTruthy();
    expect(screen.getByText("NOTES · 1")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the dialog and text when saving fails", async () => {
    const onAddNote = vi
      .fn()
      .mockRejectedValueOnce(new Error("Photo log not found"))
      .mockResolvedValueOnce([savedNote]);
    renderPage(onAddNote);

    writeNote("Follow up in 4 weeks.");

    expect((await screen.findByRole("alert")).textContent).toContain("Photo log not found");
    expect((screen.getByLabelText("Note") as HTMLTextAreaElement).value).toBe("Follow up in 4 weeks.");
    expect(screen.getByText("NOTES · 0")).toBeTruthy();

    fireEvent.click(screen.getAllByRole("button", { name: "Add note" }).at(-1)!);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onAddNote).toHaveBeenCalledTimes(2);
  });

  it("edits a note and shows the stored text with an edited marker", async () => {
    const edited = {
      ...savedNote,
      text: "Thickening improved.",
      edited: "Edited 16:00 by Dr. Doctor A",
    };
    const onEditNote = vi.fn().mockResolvedValue([edited]);
    renderPage(undefined, { onEditNote, notes: [savedNote] });

    fireEvent.click(screen.getByRole("button", { name: /More options for note/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit note" }));
    const textarea = screen.getByLabelText("Note") as HTMLTextAreaElement;
    expect(textarea.value).toBe(savedNote.text);
    const save = screen.getByRole("button", { name: "Save changes" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    fireEvent.change(textarea, { target: { value: " Thickening improved. " } });
    fireEvent.click(save);

    expect(onEditNote).toHaveBeenCalledWith("note-1", "Thickening improved.");
    expect(await screen.findByText("Thickening improved.")).toBeTruthy();
    expect(screen.getByText(/Edited 16:00 by Dr. Doctor A/)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("deletes a note after confirmation with an optional reason", async () => {
    const onDeleteNote = vi.fn().mockResolvedValue([]);
    renderPage(undefined, { onDeleteNote, notes: [savedNote] });

    fireEvent.click(screen.getByRole("button", { name: /More options for note/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete note" }));
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Reason (optional)"), {
      target: { value: "Wrong patient" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Delete note" }));

    expect(onDeleteNote).toHaveBeenCalledWith("note-1", "Wrong patient");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByText("NOTES · 0")).toBeTruthy();
  });

  it("keeps the note when deleting fails", async () => {
    const onDeleteNote = vi.fn().mockRejectedValue(new Error("Note not found"));
    renderPage(undefined, { onDeleteNote, notes: [savedNote] });

    fireEvent.click(screen.getByRole("button", { name: /More options for note/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete note" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete note" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Note not found");
    expect(onDeleteNote).toHaveBeenCalledWith("note-1", undefined);
    expect(screen.getByText("NOTES · 1")).toBeTruthy();
  });
});
