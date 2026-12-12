import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getBackupRetention,
  getBackupRun,
  listBackupRuns,
  startBackup,
  updateBackupRetention,
} from "./system-backups";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiGet: mocks.get, apiPost: mocks.post, apiPut: mocks.put }));

beforeEach(() => vi.clearAllMocks());

describe("system backup API", () => {
  it("uses the documented backup routes", async () => {
    await listBackupRuns();
    await listBackupRuns("c+1");
    await getBackupRun("id/1");
    await getBackupRetention();
    await startBackup();
    await updateBackupRetention({ daily: 30, monthly: 12 });
    expect(mocks.get).toHaveBeenNthCalledWith(1, "/system-admin/backups?limit=10");
    expect(mocks.get).toHaveBeenNthCalledWith(2, "/system-admin/backups?limit=10&cursor=c%2B1");
    expect(mocks.get).toHaveBeenNthCalledWith(3, "/system-admin/backups/id%2F1");
    expect(mocks.get).toHaveBeenNthCalledWith(4, "/system-admin/backups/retention");
    expect(mocks.post).toHaveBeenCalledWith("/system-admin/backups", {});
    expect(mocks.put).toHaveBeenCalledWith("/system-admin/backups/retention", { daily: 30, monthly: 12 });
  });
});
