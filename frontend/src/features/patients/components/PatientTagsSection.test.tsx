import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PatientTagsSection from "./PatientTagsSection";

const router = { replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const api = vi.hoisted(() => ({
  getPatientTags: vi.fn(),
  createPatientTag: vi.fn(),
  replacePatientTags: vi.fn(),
}));
vi.mock("@/features/patients/api/patients", () => ({
  ...api,
  PATIENT_TAG_COLORS: ["orange", "red", "yellow", "green", "teal", "blue", "purple", "grey"],
}));

const myTag = (id: string, tagName: string, color = "orange") => ({
  id,
  tagName,
  color,
  createdAt: "",
  updatedAt: "",
});
const followUp = { id: "t1", name: "Follow-up", color: "orange" as const };
const teaching = { id: "t2", name: "Teaching case", color: "blue" as const };

beforeEach(() => {
  api.getPatientTags.mockResolvedValue([myTag("t1", "Follow-up"), myTag("t2", "Teaching case", "blue")]);
  api.replacePatientTags.mockImplementation(async (_patientId: string, tagIds: string[]) => ({
    tags: [followUp, teaching, { id: "t3", name: "Research", color: "red" }].filter((tag) =>
      tagIds.includes(tag.id),
    ),
  }));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function assignedNames() {
  return within(screen.getByRole("list", { name: "Tags on this patient" }))
    .getAllByRole("listitem")
    .map((item) => item.textContent?.replace("×", "").trim())
    .filter((text) => text && text !== "Tag");
}

describe("PatientTagsSection", () => {
  it("assigns one of the user's tags from the picker and saves it", async () => {
    render(<PatientTagsSection initialTags={[followUp]} patientId="p1" />);

    fireEvent.click(screen.getByRole("button", { name: "Tag" }));
    const teachingOption = await screen.findByRole("menuitemcheckbox", { name: /Teaching case/ });
    expect(screen.getByRole("menuitemcheckbox", { name: /Follow-up/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(teachingOption);

    expect(api.replacePatientTags).toHaveBeenCalledWith("p1", ["t1", "t2"]);
    await waitFor(() => expect(assignedNames()).toEqual(["Follow-up", "Teaching case"]));
  });

  it("removes a tag with its × button", async () => {
    render(<PatientTagsSection initialTags={[followUp, teaching]} patientId="p1" />);

    fireEvent.click(screen.getByRole("button", { name: "Remove tag Follow-up" }));

    expect(api.replacePatientTags).toHaveBeenCalledWith("p1", ["t2"]);
    await waitFor(() => expect(assignedNames()).toEqual(["Teaching case"]));
  });

  it("creates a new tag from the search box and assigns it", async () => {
    api.createPatientTag.mockResolvedValue(myTag("t3", "Research", "red"));
    render(<PatientTagsSection initialTags={[]} patientId="p1" />);

    fireEvent.click(screen.getByRole("button", { name: "Tag" }));
    await screen.findByRole("menuitemcheckbox", { name: /Follow-up/ });
    fireEvent.change(screen.getByLabelText("Find or create a tag"), { target: { value: "Research" } });
    expect(screen.queryByRole("menuitemcheckbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Create “Research”" }));

    await waitFor(() => expect(api.replacePatientTags).toHaveBeenCalledWith("p1", ["t3"]));
    expect(api.createPatientTag).toHaveBeenCalledWith({ name: "Research", color: "yellow" });
    await waitFor(() => expect(assignedNames()).toEqual(["Research"]));
  });

  it("does not offer to create a tag that already exists, ignoring case", async () => {
    render(<PatientTagsSection initialTags={[]} patientId="p1" />);
    fireEvent.click(screen.getByRole("button", { name: "Tag" }));
    await screen.findByRole("menuitemcheckbox", { name: /Follow-up/ });

    fireEvent.change(screen.getByLabelText("Find or create a tag"), { target: { value: "follow-UP" } });
    expect(screen.queryByRole("button", { name: /Create/ })).toBeNull();
    expect(screen.getByRole("menuitemcheckbox", { name: /Follow-up/ })).toBeTruthy();
  });

  it("keeps the saved tags and shows an error when saving fails", async () => {
    api.replacePatientTags.mockRejectedValueOnce(new Error("Patient not found"));
    render(<PatientTagsSection initialTags={[followUp]} patientId="p1" />);

    fireEvent.click(screen.getByRole("button", { name: "Remove tag Follow-up" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Patient not found");
    expect(assignedNames()).toEqual(["Follow-up"]);
  });
});
