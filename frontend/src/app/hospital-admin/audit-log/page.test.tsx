import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HospitalAuditRoute from "./page";

const mocks = vi.hoisted(() => ({ cookies: vi.fn(), redirect: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: mocks.cookies }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/components/auth/SessionRefresh", () => ({
  default: ({ loginPath }: { loginPath: string }) => <p>{`SESSION_REFRESH:${loginPath}`}</p>,
}));
vi.mock("@/features/audit/components/HospitalAuditLogPage", () => ({
  default: ({ hospitalName }: { hospitalName: string }) => <p>Audit for {hospitalName}</p>,
}));
beforeEach(() => {
  mocks.cookies.mockResolvedValue({ get: () => ({ value: "token" }) });
  mocks.redirect.mockImplementation((path: string) => { throw new Error(`REDIRECT:${path}`); });
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("hospital audit authorization", () => {
  it("renders the current hospital for an authorized context", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({
      interface: "hospital_admin_web", role: "hospital_admin", hospital: { name: "Hospital A" },
      user: { firstName: "Admin", lastName: "A" },
    })));
    render(await HospitalAuditRoute());
    expect(screen.getByText("Audit for Hospital A")).toBeTruthy();
  });
  it.each([
    { interface: "app", role: "hospital_admin" }, { interface: "hospital_admin_web", role: "doctor" },
  ])("denies other contexts", async (context) => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify(context)));
    render(await HospitalAuditRoute());
    expect(screen.getByRole("heading", { name: "Hospital admin access required" })).toBeTruthy();
  });
  it("renews missing and expired sessions before going to login", async () => {
    mocks.cookies.mockResolvedValueOnce({ get: () => undefined });
    render(await HospitalAuditRoute());
    expect(screen.getByText("SESSION_REFRESH:/hospital-admin")).toBeTruthy();
    cleanup();
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 401 }));
    render(await HospitalAuditRoute());
    expect(screen.getByText("SESSION_REFRESH:/hospital-admin")).toBeTruthy();
    cleanup();
  });
  it("denies a 403 response", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 403 }));
    render(await HospitalAuditRoute());
    expect(screen.getByRole("heading", { name: "Hospital admin access required" })).toBeTruthy();
  });
});
