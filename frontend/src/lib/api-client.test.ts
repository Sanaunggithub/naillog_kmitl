import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientError, apiDelete, apiGet, apiPatch } from "./api-client";

afterEach(() => vi.unstubAllGlobals());

describe("API client errors", () => {
  it("preserves error code and validation messages without changing status or kind", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ statusCode: 409, message: "Already a member", error: "Conflict", code: "ALREADY_MEMBER" }),
      { status: 409 },
    )));
    await expect(apiGet("/test")).rejects.toMatchObject({
      message: "Already a member", kind: "http", status: 409, code: "ALREADY_MEMBER",
    });
  });

  describe("API client mutations", () => {
    it("sends PATCH requests with JSON and included credentials", async () => {
      const fetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ id: "hospital-1" }), { status: 200 }),
      );
      vi.stubGlobal("fetch", fetch);

      await apiPatch("/system-admin/hospitals/hospital-1", {
        nameEn: "Updated Hospital",
      });

      expect(fetch).toHaveBeenCalledWith(
        "http://localhost:3001/api/v1/system-admin/hospitals/hospital-1",
        expect.objectContaining({
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nameEn: "Updated Hospital" }),
        }),
      );
    });

    it("sends DELETE requests with included credentials", async () => {
      const fetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ id: "hospital-1", status: "deleted" }), {
          status: 200,
        }),
      );
      vi.stubGlobal("fetch", fetch);

      await apiDelete("/system-admin/hospitals/hospital-1");

      expect(fetch).toHaveBeenCalledWith(
        "http://localhost:3001/api/v1/system-admin/hospitals/hospital-1",
        expect.objectContaining({
          method: "DELETE",
          credentials: "include",
        }),
      );
    });
  });

  it("continues supporting responses without a code", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ message: ["First", "Second"] }), { status: 400 },
    )));
    const error = await apiGet("/test").catch((value: unknown) => value);
    expect(error).toBeInstanceOf(ApiClientError);
    expect(error).toMatchObject({ message: "First, Second", kind: "validation", status: 400, code: undefined });
  });

  it.each([401, 403])("keeps status %s when mapping authorization errors", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ message: "Denied" }), { status },
    )));
    await expect(apiGet("/test")).rejects.toMatchObject({ kind: "unauthorized", status });
  });
});
