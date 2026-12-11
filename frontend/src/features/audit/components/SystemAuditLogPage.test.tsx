import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SystemAuditLog } from "@/features/audit/api/system-audit";
import SystemAuditLogPage from "./SystemAuditLogPage";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  export: vi.fn(),
}));

vi.mock("@/features/audit/api/system-audit", () => ({
  listSystemAuditLogs: mocks.list,
  exportSystemAuditLogs: mocks.export,
  SYSTEM_AUDIT_PAGE_SIZE: 20,
}));
vi.mock("@/components/layouts/admin-sidebar", () => ({
  AdminSidebar: () => null,
}));

const hospitalLog: SystemAuditLog = {
  id: "log-1",
  occurredAt: "2025-01-02T03:04:05.000Z",
  userId: "user-12345678",
  actorName: "Somchai Admin",
  role: "system_admin",
  hospitalId: null,
  hospitalName: null,
  sessionId: null,
  action: "CREATED",
  itemType: "hospital",
  itemId: "hospital-1",
  targetLabel: "Riverside Hospital",
  patientId: null,
  changes: { new: { nameEn: "Riverside Hospital", address: "Bangkok" } },
  interface: null,
  device: null,
  ipAddress: null,
};

const clinicalLog: SystemAuditLog = {
  ...hospitalLog,
  id: "log-clinical",
  action: "UPDATED",
  itemType: "patient",
  itemId: "private-patient-id",
  targetLabel: null,
  patientId: "private-patient-id",
  changes: { diagnosis: "private clinical detail" },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.list.mockResolvedValue({ items: [hospitalLog, clinicalLog], nextCursor: null });
  mocks.export.mockResolvedValue({
    blob: new Blob(["audit csv"], { type: "text/csv" }),
    filename: "audit-logs.csv",
  });
  vi.stubGlobal("URL", {
    ...URL,
    createObjectURL: vi.fn(() => "blob:audit"),
    revokeObjectURL: vi.fn(),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("system audit log page", () => {
  it("loads audit events and hides clinical record identifiers and details", async () => {
    render(<SystemAuditLogPage />);

    expect(await screen.findByText("Created")).toBeTruthy();
    for (const heading of ["Time", "User", "Action", "Target", "Details"]) {
      expect(screen.getByRole("columnheader", { name: heading })).toBeTruthy();
    }
    expect(screen.getAllByText("Somchai Admin")).toHaveLength(2);
    expect(screen.queryByText(/User user-123/)).toBeNull();
    expect(screen.getByText("Hospital · Riverside Hospital")).toBeTruthy();
    expect(screen.getByText('Created hospital "Riverside Hospital".')).toBeTruthy();
    expect(screen.getByText("Clinical record")).toBeTruthy();
    expect(screen.getByText(/Record details are hidden from system admins\./)).toBeTruthy();
    expect(screen.queryByText(/hospital-1/)).toBeNull();
    expect(screen.queryByText(/\{/)).toBeNull();
    expect(screen.queryByText("private-patient-id")).toBeNull();
    expect(screen.queryByText(/private clinical detail/)).toBeNull();
    expect(mocks.list).toHaveBeenCalledWith(
      expect.objectContaining({ from: expect.any(String), to: expect.any(String) }),
    );
  });

  it("limits each page and navigates forward and backward using cursors", async () => {
    mocks.list
      .mockResolvedValueOnce({ items: [hospitalLog], nextCursor: "cursor-1" })
      .mockResolvedValueOnce({
        items: [{ ...hospitalLog, id: "log-2", action: "UPDATED" }],
        nextCursor: null,
      })
      .mockResolvedValueOnce({ items: [hospitalLog], nextCursor: "cursor-1" });
    render(<SystemAuditLogPage />);
    await screen.findByText("Hospital · Riverside Hospital");

    expect(mocks.list).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ limit: 20 }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    await waitFor(() => {
      expect(mocks.list).toHaveBeenLastCalledWith(
        expect.objectContaining({
          cursor: "cursor-1",
          limit: 20,
          from: expect.any(String),
          to: expect.any(String),
        }),
      );
    });
    expect(await screen.findByText("Updated")).toBeTruthy();
    expect(screen.getByText("Page 2")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    await waitFor(() => {
      expect(mocks.list).toHaveBeenLastCalledWith(
        expect.objectContaining({
          cursor: undefined,
          limit: 20,
          from: expect.any(String),
          to: expect.any(String),
        }),
      );
    });
    expect(await screen.findByText("Page 1")).toBeTruthy();
  });

  it("exports the API CSV using the selected date range", async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<SystemAuditLogPage />);
    await screen.findByText("Hospital · Riverside Hospital");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search audit log" }), {
      target: { value: "Created" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));

    await waitFor(() => expect(mocks.export).toHaveBeenCalledWith(
      expect.objectContaining({ from: expect.any(String), to: expect.any(String) }),
    ));
    expect(clickSpy).toHaveBeenCalled();
    expect((await screen.findByRole("status")).textContent).toContain(
      "CSV export uses the selected date range",
    );
  });
});
