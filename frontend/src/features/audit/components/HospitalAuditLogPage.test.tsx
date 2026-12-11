import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api-client";
import HospitalAuditLogPage from "./HospitalAuditLogPage";
vi.mock("@/components/layouts/admin-sidebar", () => ({ AdminSidebar: () => null }));

const mocks = vi.hoisted(() => ({ list: vi.fn(), exportCsv: vi.fn(), router: { replace: vi.fn() } }));
vi.mock("../api/hospital-audit", async (original) => ({
  ...await original<typeof import("../api/hospital-audit")>(),
  listAuditLogs: mocks.list, exportAuditLogs: mocks.exportCsv,
}));
vi.mock("next/navigation", () => ({ useRouter: () => mocks.router }));

const entry = { id: "1", occurredAt: "2026-10-27T17:00:00Z", userId: "actor", role: "doctor",
  hospitalId: "h", sessionId: null, action: "UPDATED", itemType: "note", itemId: "note-1",
  patientId: "patient-1", changes: { text: { old: "before", new: "after" } }, interface: "app", device: null, ipAddress: null,
  actorName: "Dr. Mali Doctor", targetLabel: null, patientLabel: "Somchai Jaidee · HN 001" };
function show() { render(<HospitalAuditLogPage hospitalName="Hospital A" />); }

beforeEach(() => {
  vi.clearAllMocks();
  mocks.list.mockResolvedValue({ items: [entry], nextCursor: null });
  mocks.exportCsv.mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("hospital audit page (BR-09)", () => {
  it("shows readable names and pages with Previous and Next, 15 per page", async () => {
    mocks.list.mockResolvedValueOnce({ items: [entry, { ...entry, id: "2", action: "LOGIN", itemType: "session", patientId: null, patientLabel: null, changes: null }], nextCursor: "20" })
      .mockResolvedValueOnce({ items: [{ ...entry, id: "3", actorName: "Nurse Ploy", patientLabel: "Anan Dee · HN 002" }], nextCursor: null })
      .mockResolvedValueOnce({ items: [entry], nextCursor: "20" });
    show();
    expect(screen.getByRole("status").textContent).toContain("Loading");
    expect(await screen.findByText("Note · Somchai Jaidee · HN 001")).toBeTruthy();
    expect(screen.getAllByText("Dr. Mali Doctor").length).toBeGreaterThan(0);
    expect(screen.getByText("Edited")).toBeTruthy();
    expect(screen.getByText(/Changed text from "before" to "after"/)).toBeTruthy();
    expect(screen.getByText("Signed in")).toBeTruthy();
    expect(mocks.list.mock.calls[0][0]).toMatchObject({ limit: 15 });
    expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Note · Anan Dee · HN 002")).toBeTruthy();
    expect(mocks.list.mock.calls[1][0]).toMatchObject({ cursor: "20", limit: 15 });
    expect(screen.queryByText("Note · Somchai Jaidee · HN 001")).toBeNull();
    expect(screen.getByText("Page 2")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByText("Note · Somchai Jaidee · HN 001")).toBeTruthy();
    expect(mocks.list.mock.calls[2][0].cursor).toBeUndefined();
  });
  it("names patient, user and invitation targets", async () => {
    mocks.list.mockResolvedValueOnce({ items: [
      { ...entry, id: "p", itemType: "patient", action: "SOFT_DELETED", targetLabel: "Somchai Jaidee · HN 001", changes: { new: { reason: "Duplicate" } } },
      { ...entry, id: "u", itemType: "user", action: "ROLE_ADDED", itemId: "u1", patientId: null, patientLabel: null, targetLabel: "Nurse Ploy", changes: { role: "hospital_staff" } },
      { ...entry, id: "i", itemType: "invitation", action: "INVITATION_REVOKED", itemId: "i1", patientId: null, patientLabel: null, targetLabel: "new@example.com", changes: null },
    ], nextCursor: null });
    show();
    expect(await screen.findByText("Deleted patient Somchai Jaidee · HN 001. Reason: Duplicate.")).toBeTruthy();
    expect(screen.getByText("Gave the Hospital staff role to Nurse Ploy.")).toBeTruthy();
    expect(screen.getByText("Invitation · new@example.com")).toBeTruthy();
    expect(screen.getByText("Revoked the invitation for new@example.com.")).toBeTruthy();
  });
  it("renders error, retry and empty state", async () => {
    mocks.list.mockRejectedValueOnce(new ApiClientError("Network error", "network")).mockResolvedValueOnce({ items: [], nextCursor: null });
    show();
    expect(await screen.findByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No entries for these filters")).toBeTruthy();
  });
  it("filters the loaded page by category and search, and reloads on date changes", async () => {
    show();
    await screen.findByText("Note · Somchai Jaidee · HN 001");
    fireEvent.click(screen.getByRole("button", { name: "Patients" }));
    expect(await screen.findByText("No entries for these filters")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    fireEvent.change(screen.getByLabelText("Search audit log"), { target: { value: "somchai" } });
    expect(await screen.findByText("Note · Somchai Jaidee · HN 001")).toBeTruthy();
    expect(mocks.list).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText("Date range"), { target: { value: "Custom range" } });
    fireEvent.change(screen.getByLabelText("From date"), { target: { value: "2026-01-01" } });
    fireEvent.change(screen.getByLabelText("To date"), { target: { value: "2026-01-31" } });
    await waitFor(() => expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ from: "2026-01-01T00:00:00+07:00", to: "2026-01-31T23:59:59.999+07:00" })));
  });
  it("exports date filters and reports 413", async () => {
    show();
    await screen.findByText("Note · Somchai Jaidee · HN 001");
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    await waitFor(() => expect(mocks.exportCsv).toHaveBeenCalledWith(expect.objectContaining({ from: expect.any(String), to: expect.any(String) })));
    mocks.exportCsv.mockRejectedValueOnce(new ApiClientError("Too many rows. Narrow the date range or filters.", "http", 413));
    await waitFor(() => expect((screen.getByRole("button", { name: "Export CSV" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(await screen.findByText("Too many rows. Narrow the date range or filters.")).toBeTruthy();
  });
  it("redirects 401 and displays forbidden for 403", async () => {
    mocks.list.mockRejectedValueOnce(new ApiClientError("Unauthorized", "unauthorized", 401));
    const { unmount } = render(<HospitalAuditLogPage hospitalName="Hospital A" />);
    await waitFor(() => expect(mocks.router.replace).toHaveBeenCalledWith("/hospital-admin"));
    unmount();
    mocks.list.mockRejectedValueOnce(new ApiClientError("Forbidden", "unauthorized", 403));
    show();
    expect(await screen.findByText(/You do not have permission/)).toBeTruthy();
  });
});
