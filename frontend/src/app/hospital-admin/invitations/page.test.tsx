import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HospitalInvitationsRoute from "./page";

const mocks = vi.hoisted(() => ({ cookies: vi.fn(), redirect: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: mocks.cookies }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/components/auth/SessionRefresh", () => ({
  default: ({ loginPath }: { loginPath: string }) => <p>{`SESSION_REFRESH:${loginPath}`}</p>,
}));
vi.mock("@/features/invitations/components/InvitationsPage", () => ({
  default: ({ hospitalName }: { hospitalName: string }) => <p>Invitations for {hospitalName}</p>,
}));

beforeEach(() => {
  mocks.cookies.mockResolvedValue({ get: () => ({ value: "token" }) });
  mocks.redirect.mockImplementation((path: string) => { throw new Error(`REDIRECT:${path}`); });
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("hospital invitation authorization", () => {
  const props = { searchParams: Promise.resolve({}) };

  it("renders for the active hospital-admin web context", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({
      interface: "hospital_admin_web", role: "hospital_admin",
      hospital: { name: "Hospital A" }, user: { firstName: "Admin", lastName: "A" },
    })));
    render(await HospitalInvitationsRoute(props));
    expect(screen.getByText("Invitations for Hospital A")).toBeTruthy();
  });

  it.each([
    { interface: "app", role: "doctor" },
    { interface: "app", role: "hospital_staff" },
    { interface: "app", role: "hospital_admin" },
    { interface: "hospital_admin_web", role: "doctor" },
  ])("denies other roles and interfaces: %o", async (context) => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify(context)));
    render(await HospitalInvitationsRoute(props));
    expect(screen.getByRole("heading", { name: "Hospital admin access required" })).toBeTruthy();
    expect(screen.queryByText(/Invitations for/)).toBeNull();
  });

  it("renews missing and expired sessions before going to login", async () => {
    mocks.cookies.mockResolvedValueOnce({ get: () => undefined });
    render(await HospitalInvitationsRoute(props));
    expect(screen.getByText("SESSION_REFRESH:/hospital-admin")).toBeTruthy();
    cleanup();
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 401 }));
    render(await HospitalInvitationsRoute(props));
    expect(screen.getByText("SESSION_REFRESH:/hospital-admin")).toBeTruthy();
    cleanup();
  });

  it("shows a forbidden page when authentication returns 403", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 403 }));
    render(await HospitalInvitationsRoute(props));
    expect(screen.getByRole("heading", { name: "Hospital admin access required" })).toBeTruthy();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
