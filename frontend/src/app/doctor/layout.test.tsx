import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DoctorLayout from "./layout";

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

describe("Doctor route authorization", () => {
  it("renders doctor routes only for an app session with the doctor role", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(JSON.stringify({ interface: "app", role: "doctor" }), {
        status: 200,
      }),
    );

    const layout = await DoctorLayout({
      children: <p>Protected doctor page</p>,
    });

    render(layout);

    expect(screen.getByText("Protected doctor page")).toBeTruthy();
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "http://localhost:3001/api/v1/auth/me",
      expect.objectContaining({
        headers: { Cookie: "naillog_access_token=test-access-token" },
        cache: "no-store",
      }),
    );
  });

  it("does not render doctor routes for hospital staff", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(JSON.stringify({ interface: "app", role: "hospital_staff" }), {
        status: 200,
      }),
    );

    const layout = await DoctorLayout({
      children: <p>Protected doctor page</p>,
    });

    render(layout);

    expect(screen.queryByText("Protected doctor page")).toBeNull();
    expect(screen.getByRole("heading", { name: "Doctor access required" })).toBeTruthy();
  });

  it("tries a session refresh (users without a valid session to login)", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(null, { status: 401 }),
    );

    render(await DoctorLayout({ children: <p>Protected doctor page</p> }));
    expect(screen.getByText("SESSION_REFRESH:/login")).toBeTruthy();
    cleanup();
  });
});
