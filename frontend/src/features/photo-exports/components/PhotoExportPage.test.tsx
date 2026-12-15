import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api-client";
import PhotoExportPage from "./PhotoExportPage";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), replace: vi.fn(), assign: vi.fn() }));
const router = { replace: mocks.replace };
vi.mock("@/lib/api-client", async (original) => ({ ...await original<typeof import("@/lib/api-client")>(), apiGet: mocks.get, apiPost: mocks.post }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/components/layouts/admin-sidebar", () => ({ AdminSidebar: () => null }));

const somchai = { id: "patient-1", name: "Somchai Ruangrit", patientHn: "HN-204871", lastVisit: null, consentStatus: "valid", hidden: false, photoUrl: null, tags: [] };
const malee = { ...somchai, id: "patient-2", name: "Malee Jaidee", patientHn: "HN-204872" };
const pending = { id: "export-1", status: "pending", fileName: "Naillog_export_2026-12-10.zip", patientCount: 2, photoCount: 5, createdAt: "2026-12-10T03:00:00Z", expiresAt: "2026-12-13T03:00:00Z", downloadUrl: null, downloadUrlExpiresAt: null };
const ready = { ...pending, status: "ready", downloadUrl: "https://files.test/export.zip?sig=1", downloadUrlExpiresAt: "2026-12-10T03:05:00Z" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockImplementation(async (path: string) => path.startsWith("/patients") ? { items: [somchai, malee], nextCursor: null } : ready);
  mocks.post.mockResolvedValue(pending);
  Object.defineProperty(window, "location", { configurable: true, value: { ...window.location, assign: mocks.assign } });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("hospital-admin photo export", () => {
  it("exports the selected patients with the chosen period and filters, then downloads", async () => {
    render(<PhotoExportPage />);
    const exportButton = screen.getByRole("button", { name: "Export photos" });
    expect(exportButton.hasAttribute("disabled")).toBe(true);

    fireEvent.click(await screen.findByRole("checkbox", { name: /Somchai Ruangrit/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Malee Jaidee/ }));
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-09-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-10-31" } });
    fireEvent.click(screen.getByRole("button", { name: "Right hand" }));
    fireEvent.click(screen.getByRole("button", { name: "D1" }));
    fireEvent.click(screen.getByRole("button", { name: "Dermoscope" }));
    fireEvent.click(screen.getByLabelText("Edited (cropped/rotated)"));
    const areaAll = screen.getByRole("group", { name: "Area" }).querySelector("button");
    expect(areaAll?.textContent).toBe("All");
    expect(areaAll?.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Export photos of 2 patients" }));

    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/hospital-admin/photo-exports", {
      patientIds: ["patient-1", "patient-2"], from: "2026-09-01", to: "2026-10-31", version: "edited",
      areas: ["right_hand"], digits: [1], modes: ["dermoscope"],
    }));
    expect(await screen.findByText(/Preparing 5 photos from 2 patients/)).toBeTruthy();

    const download = await screen.findByRole("button", { name: "Download ZIP" }, { timeout: 3000 });
    fireEvent.click(download);
    await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith(ready.downloadUrl));
    expect(mocks.get).toHaveBeenCalledWith("/hospital-admin/photo-exports/export-1", { cache: "no-store" });
  });

  it("selects All by default and clears a filter with All", async () => {
    render(<PhotoExportPage />);
    fireEvent.click(await screen.findByRole("checkbox", { name: /Somchai Ruangrit/ }));
    const allButtons = screen.getAllByRole("button", { name: "All" });
    expect(allButtons).toHaveLength(3);
    for (const button of allButtons) expect(button.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Left foot" }));
    expect(allButtons[0].getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(allButtons[0]);
    expect(allButtons[0].getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Left foot" }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Export photos of 1 patient" }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/hospital-admin/photo-exports", expect.not.objectContaining({ areas: expect.anything() })));
  });

  it("blocks an inverted date range and lets patients be removed", async () => {
    render(<PhotoExportPage />);
    fireEvent.click(await screen.findByRole("checkbox", { name: /Somchai Ruangrit/ }));
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-10-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-09-01" } });
    expect(screen.getByText("The start date must be on or before the end date.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Export photos of 1 patient" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Remove Somchai Ruangrit" }));
    expect(screen.getByText("No patients selected yet.")).toBeTruthy();
  });

  it("shows server errors and redirects on an expired session", async () => {
    mocks.post.mockRejectedValueOnce(new ApiClientError("No photos match the selected patients, dates and filters.", "validation", 422, "NO_PHOTOS"));
    render(<PhotoExportPage />);
    fireEvent.click(await screen.findByRole("checkbox", { name: /Somchai Ruangrit/ }));
    fireEvent.click(screen.getByRole("button", { name: "Export photos of 1 patient" }));
    expect((await screen.findByRole("alert")).textContent).toBe("No photos match the selected patients, dates and filters.");

    mocks.post.mockRejectedValueOnce(new ApiClientError("Unauthorized", "unauthorized", 401));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Export photos of 1 patient" })); });
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/hospital-admin"));
  });
});
