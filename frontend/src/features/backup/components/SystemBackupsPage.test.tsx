import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api-client";
import SystemBackupsPage, { BACKUP_POLL_INTERVAL_MS } from "./SystemBackupsPage";
vi.mock("@/components/layouts/admin-sidebar", () => ({ AdminSidebar: () => null }));

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  router: { push: vi.fn(), replace: vi.fn() },
}));
vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api-client")>(),
  apiGet: mocks.get,
  apiPost: mocks.post,
  apiPut: mocks.put,
}));
vi.mock("next/navigation", () => ({ useRouter: () => mocks.router, usePathname: () => "/system-admin/backups" }));

const completed = {
  id: "run-1", startedAt: "2026-10-27T19:00:00Z", completedAt: "2026-10-27T19:41:00Z",
  backupType: "full", triggerType: "scheduled", retentionClass: "daily", expiresAt: "2026-11-26T19:00:00Z",
  sizeBytes: "442381631488", status: "completed", startedBy: null, durationMs: 2_460_000, errorSummary: null,
};
const failed = { ...completed, id: "run-0", startedAt: "2026-10-26T19:00:00Z", status: "failed", sizeBytes: null, errorSummary: "Storage copy failed." };
const retention = { daily: { keepCount: 30, enabled: true }, monthly: { keepCount: 12, enabled: true } };

let listResponses: unknown[];
function routeGet(path: string) {
  if (path === "/system-admin/backups/retention") return Promise.resolve(retention);
  if (path.startsWith("/system-admin/backups/")) {
    return Promise.resolve({ ...completed, artifacts: [
      { component: "database", status: "completed", sizeBytes: "1024", checksum: "abc123", storageLocation: "x", errorSummary: null },
    ] });
  }
  return Promise.resolve(listResponses.length > 1 ? listResponses.shift() : listResponses[0]);
}
const listCalls = () => mocks.get.mock.calls.filter(([path]) => String(path).startsWith("/system-admin/backups") && !String(path).includes("/retention") && !/backups\/[^?]/.test(String(path)));

beforeEach(() => {
  vi.clearAllMocks();
  listResponses = [{ items: [completed, failed], nextCursor: null }];
  mocks.get.mockImplementation(routeGet);
  mocks.post.mockResolvedValue({ id: "run-2", status: "queued" });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("system backups page", () => {
  it("renders real backup history, summary and retention", async () => {
    render(<SystemBackupsPage />);
    expect(await screen.findByText("Storage copy failed.")).toBeTruthy();
    const summary = screen.getByRole("region", { name: "Backup summary" });
    expect(within(summary).getByText("28 Oct 2026, 02:41")).toBeTruthy();
    expect(within(summary).getAllByText("412.0 GB")).toHaveLength(1);
    expect(await within(summary).findByText("30 daily · 12 monthly")).toBeTruthy();
    expect(screen.getAllByText("System").length).toBeGreaterThan(0);
    expect(screen.getAllByText("41m 0s")).toHaveLength(2);
  });

  it("starts a backup and polls while it is active", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const running = { ...completed, id: "run-2", status: "running", completedAt: null, sizeBytes: null };
    listResponses = [
      { items: [completed], nextCursor: null },
      { items: [running, completed], nextCursor: null },
      { items: [{ ...running, status: "completed", completedAt: "2026-10-28T00:00:00Z" }, completed], nextCursor: null },
    ];
    render(<SystemBackupsPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Back up now/ }));
    expect(await screen.findByRole("button", { name: /Backup in progress/ })).toBeTruthy();
    expect(mocks.post).toHaveBeenCalledWith("/system-admin/backups", {});
    await act(async () => { await vi.advanceTimersByTimeAsync(BACKUP_POLL_INTERVAL_MS); });
    expect(await screen.findByRole("button", { name: /Back up now/ })).toBeTruthy();
    expect(listCalls()).toHaveLength(3);
  });

  it("explains a backup that is already in progress", async () => {
    mocks.post.mockRejectedValue(new ApiClientError("Conflict", "http", 409, "BACKUP_IN_PROGRESS"));
    render(<SystemBackupsPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Back up now/ }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/already running/);
  });

  it("shows run details with artifacts", async () => {
    render(<SystemBackupsPage />);
    fireEvent.click((await screen.findAllByRole("button", { name: /View details/ }))[0]);
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("abc123")).toBeTruthy();
    expect(mocks.get).toHaveBeenCalledWith("/system-admin/backups/run-1");
  });

  it("validates and saves retention", async () => {
    mocks.put.mockResolvedValue({ daily: { keepCount: 14, enabled: true }, monthly: { keepCount: 6, enabled: true } });
    render(<SystemBackupsPage />);
    await screen.findByText("30 daily · 12 monthly");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Daily backups to keep"), { target: { value: "0" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save retention" }));
    expect(within(dialog).getByRole("alert").textContent).toMatch(/1 to 3650/);
    expect(mocks.put).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText("Daily backups to keep"), { target: { value: "14" } });
    fireEvent.change(within(dialog).getByLabelText("Monthly backups to keep"), { target: { value: "6" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save retention" }));
    expect(await screen.findByText("14 daily · 6 monthly")).toBeTruthy();
    expect(mocks.put).toHaveBeenCalledWith("/system-admin/backups/retention", { daily: 14, monthly: 6 });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("paginates and shows the empty state", async () => {
    listResponses = [{ items: [completed], nextCursor: "run-1" }, { items: [failed], nextCursor: null }];
    render(<SystemBackupsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Storage copy failed.")).toBeTruthy();
    expect(mocks.get).toHaveBeenCalledWith("/system-admin/backups?cursor=run-1");
    cleanup();
    listResponses = [{ items: [], nextCursor: null }];
    render(<SystemBackupsPage />);
    expect(await screen.findByText("No backups have run yet.")).toBeTruthy();
  });

  it("redirects an expired session to login", async () => {
    mocks.get.mockRejectedValue(new ApiClientError("Unauthorized", "unauthorized", 401));
    render(<SystemBackupsPage />);
    await waitFor(() => expect(mocks.router.replace).toHaveBeenCalledWith("/system-admin"));
  });
});
