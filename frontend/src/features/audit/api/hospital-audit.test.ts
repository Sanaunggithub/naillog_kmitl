import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api-client";
import { bangkokDay, exportAuditLogs, listAuditLogs } from "./hospital-audit";

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("hospital audit API", () => {
  const filters = { from: "2026-10-01T00:00:00+07:00", to: "2026-10-31T23:59:59.999+07:00" };
  it("requests a cursor page with credentials and encoded dates", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [], nextCursor: null })));
    vi.stubGlobal("fetch", fetchMock);
    await listAuditLogs({ ...filters, cursor: "123", limit: 20 });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/v1/hospital-admin/audit-logs?");
    expect(new URL(url).searchParams.get("from")).toBe(filters.from);
    expect(new URL(url).searchParams.get("cursor")).toBe("123");
    expect(options.credentials).toBe("include");
  });
  it("downloads a CSV using a Bangkok date", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-27T17:00:00Z"));
    const fetchMock = vi.fn().mockResolvedValue(new Response("csv"));
    vi.stubGlobal("fetch", fetchMock);
    const create = vi.fn().mockReturnValue("blob:test");
    const revoke = vi.fn();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe("Naillog_audit_log_2026-10-28.csv");
    });
    try {
      await exportAuditLogs(filters);
      expect(fetchMock.mock.calls[0][1].credentials).toBe("include");
      expect(new URL(fetchMock.mock.calls[0][0]).searchParams.get("to")).toBe(filters.to);
      expect(click).toHaveBeenCalledOnce();
      expect(revoke).toHaveBeenCalledWith("blob:test");
      expect(bangkokDay(new Date())).toBe("2026-10-28");
    } finally { vi.useRealTimers(); }
  });
  it.each([401, 403, 413])("preserves export HTTP status %s", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status })));
    await expect(exportAuditLogs(filters)).rejects.toMatchObject({
      status, ...(status === 413 ? { message: "Too many rows. Narrow the date range or filters." } : {}),
    } satisfies Partial<ApiClientError>);
  });
});
