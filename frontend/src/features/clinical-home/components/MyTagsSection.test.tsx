import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api-client";
import MyTagsSection from "./MyTagsSection";

const router = { replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const api = vi.hoisted(() => ({
  getPatientTags: vi.fn(),
  createPatientTag: vi.fn(),
  updatePatientTag: vi.fn(),
  deletePatientTag: vi.fn(),
}));
vi.mock("@/features/patients/api/patients", () => ({
  ...api,
  PATIENT_TAG_COLORS: ["orange", "red", "yellow", "green", "teal", "blue", "purple", "grey"],
}));

const tag = (id: string, tagName: string, color = "orange") => ({
  id,
  tagName,
  color,
  createdAt: "",
  updatedAt: "",
});

beforeEach(() => {
  api.getPatientTags.mockResolvedValue([tag("t2", "Teaching case", "blue"), tag("t1", "Follow-up")]);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function tagNames() {
  return within(screen.getByRole("list", { name: "Your tags" }))
    .getAllByRole("listitem")
    .map((item) => item.textContent ?? "");
}

describe("MyTagsSection", () => {
  it("lists the user's own tags sorted by name", async () => {
    render(<MyTagsSection />);
    expect(await screen.findByText("2 tags")).toBeTruthy();
    expect(tagNames()[0]).toContain("Follow-up");
    expect(tagNames()[1]).toContain("Teaching case");
  });

  it("creates a tag with a chosen color", async () => {
    api.createPatientTag.mockResolvedValue(tag("t3", "Check culture", "green"));
    render(<MyTagsSection />);
    await screen.findByText("2 tags");

    fireEvent.click(screen.getByRole("button", { name: "New tag" }));
    fireEvent.change(screen.getByLabelText("Tag name"), { target: { value: "  Check culture " } });
    fireEvent.click(screen.getByRole("button", { name: "Green" }));
    fireEvent.click(screen.getByRole("button", { name: "Create tag" }));

    expect(api.createPatientTag).toHaveBeenCalledWith({ name: "Check culture", color: "green" });
    expect(await screen.findByText("3 tags")).toBeTruthy();
    expect(tagNames()[0]).toContain("Check culture");
  });

  it("blocks a duplicate name and shows the server's conflict", async () => {
    api.createPatientTag.mockRejectedValue(
      new ApiClientError("Tag name already exists", "http", 409, "TAG_NAME_EXISTS"),
    );
    render(<MyTagsSection />);
    await screen.findByText("2 tags");

    fireEvent.click(screen.getByRole("button", { name: "New tag" }));
    fireEvent.change(screen.getByLabelText("Tag name"), { target: { value: "follow-UP" } });
    fireEvent.click(screen.getByRole("button", { name: "Create tag" }));
    expect((await screen.findByRole("alert")).textContent).toContain("already have a tag");
    expect(api.createPatientTag).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Tag name"), { target: { value: "Research" } });
    fireEvent.click(screen.getByRole("button", { name: "Create tag" }));
    await waitFor(() => expect(api.createPatientTag).toHaveBeenCalledTimes(1));
    expect((await screen.findByRole("alert")).textContent).toContain("already have a tag");
  });

  it("renames and recolors a tag, sending only what changed", async () => {
    api.updatePatientTag.mockResolvedValue(tag("t1", "Follow-up March", "red"));
    render(<MyTagsSection />);
    await screen.findByText("2 tags");

    fireEvent.click(screen.getByRole("button", { name: "Edit tag Follow-up" }));
    expect((screen.getByLabelText("Tag name") as HTMLInputElement).value).toBe("Follow-up");
    fireEvent.change(screen.getByLabelText("Tag name"), { target: { value: "Follow-up March" } });
    fireEvent.click(screen.getByRole("button", { name: "Red" }));
    fireEvent.click(screen.getByRole("button", { name: "Save tag" }));

    expect(api.updatePatientTag).toHaveBeenCalledWith("t1", { name: "Follow-up March", color: "red" });
    expect(await screen.findByText(/Follow-up March/, { selector: "span" })).toBeTruthy();
  });

  it("deletes a tag after confirmation", async () => {
    api.deletePatientTag.mockResolvedValue({ success: true });
    render(<MyTagsSection />);
    await screen.findByText("2 tags");

    fireEvent.click(screen.getByRole("button", { name: "Delete tag Teaching case" }));
    expect(screen.getByText(/removed from your patients/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(api.deletePatientTag).toHaveBeenCalledWith("t2");
    expect(await screen.findByText("1 tag")).toBeTruthy();
    expect(screen.queryByText("Teaching case")).toBeNull();
  });
});
