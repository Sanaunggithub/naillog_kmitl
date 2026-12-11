import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HospitalAdminProtectedLayout from "./layout";
import { HospitalAdminShell } from "@/components/layouts/hospital-admin-shell";

const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: mocks.cookies,
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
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

  it("shows the signed-in hospital admin and hospital in the sidebar", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          interface: "hospital_admin_web",
          role: "hospital_admin",
          user: { firstName: "Anong", lastName: "Suk", title: "Dr." },
          hospital: { id: "h1", name: "Riverside Hospital" },
        }),
        { status: 200 },
      ),
    );

    const layout = await HospitalAdminProtectedLayout({
      children: (
        <HospitalAdminShell activeHref="/hospital-admin/users">
          <p>Users</p>
        </HospitalAdminShell>
      ),
    });

    render(layout);

    expect(screen.getByText("Dr. Anong Suk")).toBeTruthy();
    expect(screen.getByText("AS")).toBeTruthy();
    expect(screen.getByText("Riverside Hospital")).toBeTruthy();
  });

  it("redirects unauthenticated users to the hospital-admin login", async () => {
    mocks.cookies.mockResolvedValue({ get: () => undefined });

    await expect(
      HospitalAdminProtectedLayout({
        children: <p>Protected hospital admin page</p>,
      }),
    ).rejects.toThrow("REDIRECT:/hospital-admin");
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

  it("redirects when the session is no longer valid", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(null, { status: 401 }),
    );

    await expect(
      HospitalAdminProtectedLayout({
        children: <p>Protected hospital admin page</p>,
      }),
    ).rejects.toThrow("REDIRECT:/hospital-admin");
  });
});
