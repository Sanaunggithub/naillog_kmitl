import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiGet, apiPost } from "./api-client";
import { refreshSession, shouldRefreshFor } from "./session-refresh";

const REFRESH_URL = "http://localhost:3001/api/v1/auth/refresh";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("session refresh (FR-SES-01)", () => {
  it("renews an expired access cookie once and retries the request", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(json({ message: "Unauthorized" }, 401))
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(json({ id: "patient-1" }));
    vi.stubGlobal("fetch", fetch);

    await expect(apiGet("/patients/patient-1")).resolves.toEqual({ id: "patient-1" });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "http://localhost:3001/api/v1/patients/patient-1",
      REFRESH_URL,
      "http://localhost:3001/api/v1/patients/patient-1",
    ]);
    expect(fetch.mock.calls[1][1]).toMatchObject({ method: "POST", credentials: "include" });
  });

  it("reports unauthorized when the session itself has ended", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(json({ message: "Unauthorized" }, 401))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", fetch);

    await expect(apiGet("/auth/me")).rejects.toMatchObject({ kind: "unauthorized", status: 401 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("shares one refresh between requests that fail at the same time", async () => {
    const fetch = vi.fn((url: string) =>
      Promise.resolve(
        url === REFRESH_URL
          ? new Response(null, { status: 200 })
          : fetch.mock.calls.filter(([called]) => called === REFRESH_URL).length === 0
            ? json({ message: "Unauthorized" }, 401)
            : json({ ok: true }),
      ),
    );
    vi.stubGlobal("fetch", fetch);

    await Promise.all([apiGet("/a"), apiGet("/b"), apiGet("/c")]);
    expect(fetch.mock.calls.filter(([url]) => url === REFRESH_URL)).toHaveLength(1);
  });

  it("does not refresh or retry a failed login", async () => {
    const fetch = vi.fn().mockResolvedValue(json({ message: "The details you entered are incorrect" }, 401));
    vi.stubGlobal("fetch", fetch);

    await expect(apiPost("/auth/hospital-admin/login", {})).rejects.toMatchObject({ status: 401 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("skips public endpoints and keeps signed-in ones", () => {
    for (const path of [
      "/auth/app/login",
      "/auth/system-admin/login",
      "/auth/refresh",
      "/auth/select-hospital",
      "/auth/reset-password",
      "/invitations/abc/accept",
      "/me/email-change/confirm",
    ]) expect(shouldRefreshFor(path)).toBe(false);
    for (const path of ["/auth/me", "/auth/logout", "/auth/switch-context", "/hospital-admin/invitations", "/me"]) {
      expect(shouldRefreshFor(path)).toBe(true);
    }
  });

  it("reuses another tab's refresh from the last few seconds instead of rotating again", async () => {
    window.localStorage.setItem("naillog:last-session-refresh", String(Date.now()));
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);

    await expect(refreshSession()).resolves.toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });
});
