import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HospitalAdminProtectedLayout from "./layout";

const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: mocks.cookies,
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));
vi.mock("@/components/auth/SessionRefresh", () => ({
  default: ({ loginPath }: { loginPath: string }) => <p>{`SESSION_REFRESH:${loginPath}`}</p>,
}));

const originalFetch = globalThis.fetch;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.cookies.mockResolvedValue({
    get: () => ({ value: "test-access-token" }),
  });
  mocks.redirect.mockImplementation((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  });
  globalThis.fetch = vi.fn();
});

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
});

describe("Hospital admin route authorization", () => {
  it("renders protected pages only for the hospital-admin web role", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          interface: "hospital_admin_web",
          role: "hospital_admin",
        }),
        { status: 200 },
      ),
    );

    const layout = await HospitalAdminProtectedLayout({
      children: <p>Protected hospital admin page</p>,
    });

    render(layout);

    expect(screen.getByText("Protected hospital admin page")).toBeTruthy();
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "http://localhost:3001/api/v1/auth/me",
      expect.objectContaining({
        headers: { Cookie: "naillog_access_token=test-access-token" },
        cache: "no-store",
      }),
    );
  });

  it("tries a session refresh (unauthenticated users to the hospital-admin login)", async () => {
    mocks.cookies.mockResolvedValue({ get: () => undefined });

    render(await HospitalAdminProtectedLayout({
        children: <p>Protected hospital admin page</p>,
      }));
    expect(screen.getByText("SESSION_REFRESH:/hospital-admin")).toBeTruthy();
    cleanup();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it.each([
    { interface: "app", role: "hospital_admin" },
    { interface: "hospital_admin_web", role: "hospital_staff" },
    { interface: "system_admin_web", role: "system_admin" },
  ])("denies a session with the wrong interface or role: %o", async (context) => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(JSON.stringify(context), { status: 200 }),
    );

    const layout = await HospitalAdminProtectedLayout({
      children: <p>Protected hospital admin page</p>,
    });

    render(layout);

    expect(screen.queryByText("Protected hospital admin page")).toBeNull();
    expect(
      screen.getByRole("heading", {
        name: "Hospital admin access required",
      }),
    ).toBeTruthy();
  });

  it("tries a session refresh (when the session is no longer valid)", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(null, { status: 401 }),
    );

    render(await HospitalAdminProtectedLayout({
        children: <p>Protected hospital admin page</p>,
      }));
    expect(screen.getByText("SESSION_REFRESH:/hospital-admin")).toBeTruthy();
    cleanup();
  });
});
