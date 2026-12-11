import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api-client";
import HospitalAuditLogPage from "./HospitalAuditLogPage";

const mocks = vi.hoisted(() => ({ list: vi.fn(), exportCsv: vi.fn(), router: { replace: vi.fn() } }));
vi.mock("../api/hospital-audit", async (original) => ({
  ...await original<typeof import("../api/hospital-audit")>(),
  listAuditLogs: mocks.list, exportAuditLogs: mocks.exportCsv,
}));
vi.mock("next/navigation", () => ({ useRouter: () => mocks.router }));

const entry = { id: "1", occurredAt: "2026-10-27T17:00:00Z", userId: "actor", role: "doctor",
  hospitalId: "h", sessionId: null, action: "UPDATED", itemType: "note", itemId: "note-1",
  patientId: "patient-1", changes: { text: { old: "before", new: "after" } }, interface: null, device: null, ipAddress: null };
function show() { render(<HospitalAuditLogPage hospitalName="Hospital A" profileName="Admin A" profileInitials="AA" />); }

beforeEach(() => {
  vi.clearAllMocks();
  mocks.list.mockResolvedValue({ items: [entry], nextCursor: null });
  mocks.exportCsv.mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("hospital audit page", () => {
  it("shows loading, entries and pagination, excluding non-change events", async () => {
    mocks.list.mockResolvedValueOnce({ items: [entry, { ...entry, id: "2", action: "LOGIN" }], nextCursor: "20" })
      .mockResolvedValueOnce({ items: [{ ...entry, id: "3", itemId: "note-2" }], nextCursor: null });
    show();
    expect(screen.getByRole("status").textContent).toContain("Loading");
    expect(await screen.findByText("Note · note-1")).toBeTruthy();
    expect(screen.queryByText("Login")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Note · note-2")).toBeTruthy();
    expect(mocks.list.mock.calls[1][0].cursor).toBe("20");
  });
  it("renders error, retry and empty state", async () => {
    mocks.list.mockRejectedValueOnce(new ApiClientError("Network error", "network")).mockResolvedValueOnce({ items: [], nextCursor: null });
    show();
    expect(await screen.findByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No entries for these filters")).toBeTruthy();
  });
  it("resets on chip, date and debounced search changes", async () => {
    show();
    await screen.findByText("Note · note-1");
    fireEvent.click(screen.getByRole("button", { name: "Patients" }));
    expect(await screen.findByText("No entries for these filters")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Date range"), { target: { value: "Custom range" } });
    fireEvent.change(screen.getByLabelText("From date"), { target: { value: "2026-01-01" } });
    fireEvent.change(screen.getByLabelText("To date"), { target: { value: "2026-01-31" } });
    await waitFor(() => expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ from: "2026-01-01T00:00:00+07:00", to: "2026-01-31T23:59:59.999+07:00" })));
    fireEvent.change(screen.getByLabelText("Search audit log"), { target: { value: "note-1" } });
    const calls = mocks.list.mock.calls.length;
    await waitFor(() => expect(mocks.list.mock.calls.length).toBeGreaterThan(calls));
  });
  it("exports date filters and reports 413", async () => {
    show();
    await screen.findByText("Note · note-1");
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    await waitFor(() => expect(mocks.exportCsv).toHaveBeenCalledWith(expect.objectContaining({ from: expect.any(String), to: expect.any(String) })));
    mocks.exportCsv.mockRejectedValueOnce(new ApiClientError("Too many rows. Narrow the date range or filters.", "http", 413));
    await waitFor(() => expect((screen.getByRole("button", { name: "Export CSV" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(await screen.findByText("Too many rows. Narrow the date range or filters.")).toBeTruthy();
  });
  it("redirects 401 and displays forbidden for 403", async () => {
    mocks.list.mockRejectedValueOnce(new ApiClientError("Unauthorized", "unauthorized", 401));
    const { unmount } = render(<HospitalAuditLogPage hospitalName="Hospital A" profileName="Admin A" profileInitials="AA" />);
    await waitFor(() => expect(mocks.router.replace).toHaveBeenCalledWith("/hospital-admin"));
    unmount();
    mocks.list.mockRejectedValueOnce(new ApiClientError("Forbidden", "unauthorized", 403));
    show();
    expect(await screen.findByText(/You do not have permission/)).toBeTruthy();
  });
});
