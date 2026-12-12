import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SystemAdminAuthorizationLayout from "./layout";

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
const systemAdminUser = {
  firstName: "System",
  lastName: "Administrator",
  title: null,
  email: "sysadmin@naillog.test",
};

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

describe("System admin route authorization", () => {
  it("renders protected routes only for a system-admin web session", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          interface: "system_admin_web",
          role: "system_admin",
          user: systemAdminUser,
        }),
        { status: 200 },
      ),
    );

    const layout = await SystemAdminAuthorizationLayout({
      children: <p>Protected system admin page</p>,
    });

    render(layout);

    expect(screen.getByText("Protected system admin page")).toBeTruthy();
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "http://localhost:3001/api/v1/auth/me",
      expect.objectContaining({
        headers: { Cookie: "naillog_access_token=test-access-token" },
        cache: "no-store",
      }),
    );
  });

  it.each([
    { interface: "app", role: "system_admin", user: systemAdminUser },
    {
      interface: "system_admin_web",
      role: "hospital_admin",
      user: systemAdminUser,
    },
  ])(
    "denies a session with the wrong interface or role: %o",
    async (context) => {
      vi.mocked(globalThis.fetch).mockResolvedValue(
        new Response(JSON.stringify(context), { status: 200 }),
      );

      const layout = await SystemAdminAuthorizationLayout({
        children: <p>Protected system admin page</p>,
      });

      render(layout);

      expect(screen.queryByText("Protected system admin page")).toBeNull();
      expect(
        screen.getByRole("heading", { name: "System admin access required" }),
      ).toBeTruthy();
    },
  );

  it("tries a session refresh (users without a valid session to the system admin login)", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(null, { status: 401 }),
    );

    render(await SystemAdminAuthorizationLayout({
        children: <p>Protected system admin page</p>,
      }));
    expect(screen.getByText("SESSION_REFRESH:/system-admin")).toBeTruthy();
    cleanup();
  });

  it("tries a session refresh (users without an access cookie to the system admin login)", async () => {
    mocks.cookies.mockResolvedValue({ get: () => undefined });

    render(await SystemAdminAuthorizationLayout({
        children: <p>Protected system admin page</p>,
      }));
    expect(screen.getByText("SESSION_REFRESH:/system-admin")).toBeTruthy();
    cleanup();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});
