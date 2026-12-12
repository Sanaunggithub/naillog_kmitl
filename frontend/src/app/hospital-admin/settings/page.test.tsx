import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HospitalSettingsRoute from "./page";

const mocks = vi.hoisted(() => ({ cookies: vi.fn(), redirect: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: mocks.cookies }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/components/auth/SessionRefresh", () => ({
  default: ({ loginPath }: { loginPath: string }) => <p>{`SESSION_REFRESH:${loginPath}`}</p>,
}));
vi.mock("@/features/hospital-settings/components/HospitalSettingsPage", () => ({
  default: ({ hospitalName }: { hospitalName: string }) => <p>Settings for {hospitalName}</p>,
}));
beforeEach(() => {
  mocks.cookies.mockResolvedValue({ get: () => ({ value: "token" }) });
  mocks.redirect.mockImplementation((path: string) => { throw new Error(`REDIRECT:${path}`); });
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("hospital settings authorization", () => {
  it("allows the hospital admin web context", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({
      interface: "hospital_admin_web", role: "hospital_admin", hospital: { name: "Hospital A" },
      user: { firstName: "Admin", lastName: "A" },
    })));
    render(await HospitalSettingsRoute());
    expect(screen.getByText("Settings for Hospital A")).toBeTruthy();
  });
  it.each([{ interface: "app", role: "hospital_admin" }, { interface: "hospital_admin_web", role: "doctor" }])("denies other contexts", async (context) => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify(context)));
    render(await HospitalSettingsRoute());
    expect(screen.getByRole("heading", { name: "Hospital admin access required" })).toBeTruthy();
  });
  it("renews missing and expired sessions before going to login", async () => {
    mocks.cookies.mockResolvedValueOnce({ get: () => undefined });
    render(await HospitalSettingsRoute());
    expect(screen.getByText("SESSION_REFRESH:/hospital-admin")).toBeTruthy();
    cleanup();
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 401 }));
    render(await HospitalSettingsRoute());
    expect(screen.getByText("SESSION_REFRESH:/hospital-admin")).toBeTruthy();
    cleanup();
  });
  it("denies 403", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 403 }));
    render(await HospitalSettingsRoute());
    expect(screen.getByRole("heading", { name: "Hospital admin access required" })).toBeTruthy();
  });
});
