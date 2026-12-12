import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ClinicalPatientsPage from "./ClinicalPatientsPage";

const router = { replace: vi.fn(), push: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/doctor/patients" }));
vi.mock("@/features/clinical-home/hooks/useClinicalIdentity", () => ({
  default: () => ({ snapshot: { status: "ready", identity: { hospital: { name: "Hospital A" } } } }),
}));
vi.mock("@/features/clinical-home/components/ClinicalBottomNavigation", () => ({ default: () => null }));

const api = vi.hoisted(() => ({ getPatients: vi.fn(), getPatientTags: vi.fn() }));
vi.mock("@/features/patients/api/patients", () => api);

const tag = (id: string, tagName: string, color = "orange") => ({ id, tagName, color, createdAt: "", updatedAt: "" });
const patient = (id: string, name: string, tags: { id: string; name: string; color: string }[] = []) => ({
  id,
  name,
  patientHn: `HN-${id}`,
  lastVisit: null,
  consentStatus: "valid",
  tags,
  hidden: false,
  photoUrl: null,
});

beforeEach(() => {
  window.history.replaceState(null, "", "/doctor/patients");
  api.getPatientTags.mockResolvedValue([tag("t1", "Follow-up"), tag("t2", "Teaching", "blue")]);
  api.getPatients.mockResolvedValue({
    items: [patient("1", "Somchai Jaidee", [{ id: "t1", name: "Follow-up", color: "orange" }])],
    nextCursor: null,
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  sessionStorage.clear();
});

const lastCallTags = () => api.getPatients.mock.calls.at(-1)?.[0]?.tagIds;

describe("ClinicalPatientsPage tag filter", () => {
  it("filters by one or several tags and keeps them in the URL", async () => {
    render(<ClinicalPatientsPage />);
    await screen.findByText("Somchai Jaidee");
    expect(lastCallTags()).toBeUndefined();

    fireEvent.click(await screen.findByRole("button", { name: "Follow-up" }));
    await waitFor(() => expect(lastCallTags()).toEqual(["t1"]));
    expect(window.location.search).toBe("?tags=t1");

    fireEvent.click(screen.getByRole("button", { name: "Teaching" }));
    await waitFor(() => expect(lastCallTags()).toEqual(["t1", "t2"]));
    expect(screen.getByText("Showing patients with any of the selected tags.")).toBeTruthy();
    expect(sessionStorage.getItem("naillog.patientListUrl")).toBe("/doctor/patients?tags=t1%2Ct2");

    fireEvent.click(screen.getByRole("button", { name: "Follow-up" }));
    await waitFor(() => expect(lastCallTags()).toEqual(["t2"]));

    fireEvent.click(screen.getByRole("button", { name: "All" }));
    await waitFor(() => expect(lastCallTags()).toBeUndefined());
    expect(window.location.search).toBe("");
  });

  it("restores the filter from the URL and ignores deleted tags", async () => {
    window.history.replaceState(null, "", "/doctor/patients?tags=t2,gone");
    render(<ClinicalPatientsPage />);

    await waitFor(() => expect(api.getPatients).toHaveBeenCalled());
    await screen.findByText("Somchai Jaidee");
    // Never asks the API for the deleted tag.
    expect(api.getPatients.mock.calls.every(([params]) => !params.tagIds?.includes("gone"))).toBe(true);
    expect(lastCallTags()).toEqual(["t2"]);
    expect(screen.getByRole("button", { name: "Teaching" }).getAttribute("aria-pressed")).toBe("true");
    expect(window.location.search).toBe("?tags=t2");
  });

  it("shows an empty message for the tag filter and a Settings link without tags", async () => {
    api.getPatients.mockResolvedValue({ items: [], nextCursor: null });
    api.getPatientTags.mockResolvedValue([]);
    render(<ClinicalPatientsPage />);

    expect((await screen.findByRole("link", { name: "Create tags in Settings" })).getAttribute("href")).toBe(
      "/doctor/settings",
    );
  });
});
