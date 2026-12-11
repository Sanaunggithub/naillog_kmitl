import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api-client";
import HospitalPatientsPage from "./HospitalPatientsPage";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), del: vi.fn(), replace: vi.fn() }));
const router = { replace: mocks.replace };
vi.mock("@/lib/api-client", async (original) => ({ ...await original<typeof import("@/lib/api-client")>(), apiGet: mocks.get, apiPost: mocks.post, apiDelete: mocks.del }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/components/layouts/admin-sidebar", () => ({ AdminSidebar: () => null }));
const patient = { id: "patient-1", name: "Somchai", patientHn: "HN-1", lastVisit: "2026-01-01T00:00:00Z", consentStatus: "pending", hidden: false, photoUrl: "https://example.test/photo", tags: [] };
beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockImplementation(async (path: string) => path === "/patients/patient-1" ? { logCount: 3, photoCount: 7 } : { items: [patient], nextCursor: "next" });
  mocks.del.mockResolvedValue({ success: true }); mocks.post.mockResolvedValue({});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("hospital patients (BR-02/07)", () => {
  it("loads, searches, sorts, includes deleted patients and pages", async () => {
    render(<HospitalPatientsPage />);
    expect(await screen.findByText("Somchai")).toBeTruthy();
    expect(screen.getByText("pending")).toBeTruthy();
    expect(screen.getByText("1 Jan 2026, 07:00")).toBeTruthy();
    expect(screen.getByRole("img", { hidden: true }).getAttribute("src")).toBe(patient.photoUrl);
    fireEvent.change(screen.getByLabelText("Search by name or HN"), { target: { value: "HN-1" } });
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith(expect.stringContaining("search=HN-1")));
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "name" } });
    fireEvent.click(screen.getByLabelText("Show deleted"));
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith(expect.stringContaining("sort=name&includeDeleted=true")));
    await waitFor(() => expect(screen.getByText("Load more").hasAttribute("disabled")).toBe(false));
    fireEvent.click(await screen.findByText("Load more"));
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith(expect.stringContaining("cursor=next")));
  });
  it("confirms deletion with counts and a reason, then reloads", async () => {
    render(<HospitalPatientsPage />);
    fireEvent.click(await screen.findByText("Delete"));
    expect(await screen.findByText(/3 logs and 7 photos/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Reason (optional)"), { target: { value: "Duplicate" } });
    fireEvent.click(screen.getByText("Confirm delete"));
    await waitFor(() => expect(mocks.del).toHaveBeenCalledWith("/patients/patient-1", { reason: "Duplicate" }));
    expect(await screen.findByText("Patient deleted successfully.")).toBeTruthy();
  });
  it("restores and shows a generic HN conflict", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<HospitalPatientsPage />);
    await screen.findByText("Somchai");
    fireEvent.click(screen.getByLabelText("Show deleted"));
    fireEvent.click(await screen.findByText("Restore"));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/patients/patient-1/restore", {}));
    expect(await screen.findByText("Patient restored successfully.")).toBeTruthy();
    mocks.post.mockRejectedValueOnce(new ApiClientError("HN already exists", "http", 409, "HN_EXISTS"));
    fireEvent.click(screen.getByText("Restore"));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "HN already exists");
  });
  it.each([401, 403])("handles list status %s", async (status) => {
    mocks.get.mockRejectedValue(new ApiClientError("Denied", "unauthorized", status));
    render(<HospitalPatientsPage />);
    expect(await screen.findByRole("alert")).toBeTruthy();
    if (status === 401) expect(mocks.replace).toHaveBeenCalledWith("/hospital-admin");
    else expect(screen.getByText(/permission to manage patients/)).toBeTruthy();
  });
  it("retries a failed list", async () => {
    mocks.get.mockRejectedValueOnce(new Error("offline"));
    render(<HospitalPatientsPage />);
    fireEvent.click(await screen.findByText("Retry"));
    expect(await screen.findByText("Somchai")).toBeTruthy();
  });
  it("shows an empty state", async () => {
    mocks.get.mockResolvedValueOnce({ items: [], nextCursor: null });
    render(<HospitalPatientsPage />);
    expect(await screen.findByText("No patients match your filters.")).toBeTruthy();
  });
  it.each([401, 403])("handles authorization status %s when deleting", async (status) => {
    mocks.del.mockRejectedValueOnce(new ApiClientError("Denied", "unauthorized", status));
    render(<HospitalPatientsPage />);
    fireEvent.click(await screen.findByText("Delete"));
    fireEvent.click(await screen.findByText("Confirm delete"));
    await screen.findByRole("alert");
    if (status === 401) expect(mocks.replace).toHaveBeenCalledWith("/hospital-admin");
    else expect(screen.getByText(/permission to manage patients/)).toBeTruthy();
    expect(screen.queryByText("Somchai")).toBeNull();
  });
  it("reports deletion errors and keeps the confirmation open", async () => {
    mocks.del.mockRejectedValueOnce(new ApiClientError("Patient not found", "http", 404));
    render(<HospitalPatientsPage />);
    fireEvent.click(await screen.findByText("Delete"));
    fireEvent.click(await screen.findByText("Confirm delete"));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Patient not found");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});
