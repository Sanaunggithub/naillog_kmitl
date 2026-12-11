import { afterEach, describe, expect, it, vi } from "vitest";
import { createVersion, getHospital, getOutdatedPatients, getVersion, listVersions, previewVersion, publishVersion, saveVersion } from "./hospital-settings";

afterEach(() => vi.unstubAllGlobals());

describe("hospital settings API", () => {
  it("uses the documented endpoints and bodies with credentials", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(JSON.stringify({})));
    vi.stubGlobal("fetch", fetchMock);
    await getHospital(); await listVersions(); await getVersion("v/1"); await createVersion();
    await saveVersion("v/1", { th: "ไทย", en: "English" }); await previewVersion("v/1");
    await publishVersion("v/1", "2026-01-01T00:00:00.000Z"); await getOutdatedPatients("v/1");
    const calls = fetchMock.mock.calls;
    expect(calls.map(([url]) => new URL(url).pathname)).toEqual([
      "/api/v1/hospital-admin/hospital", "/api/v1/hospital-admin/consent/versions",
      "/api/v1/hospital-admin/consent/versions/v%2F1", "/api/v1/hospital-admin/consent/versions",
      "/api/v1/hospital-admin/consent/versions/v%2F1", "/api/v1/hospital-admin/consent/versions/v%2F1/preview",
      "/api/v1/hospital-admin/consent/versions/v%2F1/publish", "/api/v1/hospital-admin/consent/versions/v%2F1/outdated-patients",
    ]);
    expect(calls.every(([, options]) => options.credentials === "include")).toBe(true);
    expect(JSON.parse(calls[4][1].body)).toEqual({ th: "ไทย", en: "English" });
    expect(JSON.parse(calls[6][1].body)).toEqual({ effectiveAt: "2026-01-01T00:00:00.000Z" });
  });
});
