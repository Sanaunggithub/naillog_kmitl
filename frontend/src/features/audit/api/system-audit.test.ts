import { beforeEach, describe, expect, it, vi } from "vitest";
import { listSystemAuditLogs } from "./system-audit";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  getFile: vi.fn(),
}));

vi.mock("@/lib/api-client", () => ({
  apiGet: mocks.get,
  apiGetFile: mocks.getFile,
}));

describe("system audit API", () => {
  beforeEach(() => vi.clearAllMocks());

  it("requests a bounded cursor page", async () => {
    mocks.get.mockResolvedValue({ items: [], nextCursor: null });
    await listSystemAuditLogs({ cursor: "cursor-1", limit: 20 });

    expect(mocks.get).toHaveBeenCalledWith(
      "/system-admin/audit-logs?cursor=cursor-1&limit=20",
    );
  });
});
