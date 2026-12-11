import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminSidebar } from "./admin-sidebar";
import { AdminSessionProvider, type AdminInterface, type AdminSession } from "./admin-session";
import { HOSPITAL_ADMIN_NAV, SYSTEM_ADMIN_NAV } from "./admin-nav";

const mocks = vi.hoisted(() => ({
  pathname: "/hospital-admin/users",
  replace: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ replace: mocks.replace, refresh: mocks.refresh }),
}));

const hospitalSession: AdminSession = {
  user: { id: "u", firstName: "Jane", lastName: "Doe", title: null },
  interface: "hospital_admin_web",
  hospital: { id: "h1", name: "Hospital A" },
  role: "hospital_admin",
  hospitals: [{ id: "h1", name: "Hospital A", roles: ["hospital_admin"] }],
};
const systemSession: AdminSession = {
  user: { id: "s", firstName: "Alex", lastName: "Smith", title: "Dr." },
  interface: "system_admin_web",
  hospital: null,
  role: "system_admin",
  hospitals: [],
};
const response = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status });
const originalFetch = globalThis.fetch;

function show(interfaceName: AdminInterface = "hospital_admin_web") {
  return render(<AdminSessionProvider interfaceName={interfaceName}><AdminSidebar /></AdminSessionProvider>);
}

beforeEach(() => {
  mocks.pathname = "/hospital-admin/users";
  mocks.replace.mockReset();
  mocks.refresh.mockReset();
  globalThis.fetch = vi.fn();
});
afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("admin sidebar", () => {
  it.each([
    ["hospital_admin_web", "/hospital-admin/users", "/hospital-admin", hospitalSession, "Jane Doe", "JD"],
    ["system_admin_web", "/system-admin/hospitals", "/system-admin", systemSession, "Dr. Alex Smith", "AS"],
  ] as const)("shows account and logo for %s", async (interfaceName, pathname, home, session, name, initials) => {
    mocks.pathname = pathname;
    vi.mocked(fetch).mockResolvedValue(response({ ...session, user: { ...session.user, email: "private@example.test" } }));
    show(interfaceName);
    expect(screen.getByRole("link", { name: "Naillog Admin home" }).getAttribute("href")).toBe(home);
    expect(await screen.findByText(name)).toBeTruthy();
    expect(screen.getByText(initials)).toBeTruthy();
    expect(screen.queryByText("private@example.test")).toBeNull();
    expect(screen.queryByText("Current hospital")).toBeNull();
    expect(fetch).toHaveBeenCalledWith("http://localhost:3001/api/v1/auth/me", expect.objectContaining({ method: "GET", credentials: "include", cache: "no-store" }));
    if (interfaceName === "hospital_admin_web") expect(screen.getByText("Hospital A")).toBeTruthy();
    else expect(screen.queryByText("Hospital A")).toBeNull();
  });

  it("shows a skeleton while loading, then a neutral fallback on failure", async () => {
    let reject!: (reason: Error) => void;
    vi.mocked(fetch).mockImplementation(() => new Promise((_resolve, fail) => { reject = fail; }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    show();
    expect(screen.getByRole("status", { name: "Loading account" })).toBeTruthy();
    reject(new Error("offline"));
    expect(await screen.findByText("Account")).toBeTruthy();
    expect(screen.queryByText("Current hospital")).toBeNull();
  });

  it("shows the hospital switcher only with multiple hospitals", async () => {
    vi.mocked(fetch).mockResolvedValue(response(hospitalSession));
    const view = show();
    await screen.findByText("Jane Doe");
    expect(screen.queryByRole("button", { name: /Switch hospital/ })).toBeNull();
    view.unmount();
    vi.mocked(fetch).mockResolvedValue(response({
      ...hospitalSession,
      hospitals: [...hospitalSession.hospitals, { id: "h2", name: "Hospital B", roles: ["hospital_admin"] }],
    }));
    show();
    const button = await screen.findByRole("button", { name: /Switch hospital/ });
    expect((button as HTMLButtonElement).disabled).toBe(false);
  });

  it.each(["doctor", "hospital_staff"])("offers the existing app link only for current-hospital %s", async (role) => {
    vi.mocked(fetch).mockResolvedValue(response({
      ...hospitalSession,
      hospitals: [{ ...hospitalSession.hospitals[0], roles: ["hospital_admin", role] }],
    }));
    show();
    expect((await screen.findByRole("link", { name: "Open Naillog app as Doctor" })).getAttribute("href")).toBe("/doctor");
  });

  it("does not offer the app for a role at another hospital", async () => {
    vi.mocked(fetch).mockResolvedValue(response({
      ...hospitalSession,
      hospitals: [...hospitalSession.hospitals, { id: "h2", name: "Hospital B", roles: ["doctor"] }],
    }));
    show();
    await screen.findByText("Jane Doe");
    expect(screen.queryByRole("link", { name: "Open Naillog app as Doctor" })).toBeNull();
  });

  it.each([
    ["hospital_admin_web", "/hospital-admin/users", "/hospital-admin", hospitalSession, false],
    ["hospital_admin_web", "/hospital-admin/users", "/hospital-admin", hospitalSession, true],
    ["system_admin_web", "/system-admin/users", "/system-admin", systemSession, false],
    ["system_admin_web", "/system-admin/users", "/system-admin", systemSession, true],
  ] as const)("clears account and redirects on logout for %s (failure=%s)", async (interfaceName, pathname, home, session, fail) => {
    mocks.pathname = pathname;
    vi.mocked(fetch).mockResolvedValueOnce(response(session));
    if (fail) vi.mocked(fetch).mockRejectedValueOnce(new Error("offline"));
    else vi.mocked(fetch).mockResolvedValueOnce(response({ success: true }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    show(interfaceName);
    await screen.findByText(new RegExp(session.user.firstName));
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith(home));
    expect(fetch).toHaveBeenLastCalledWith("http://localhost:3001/api/v1/auth/logout", expect.objectContaining({ method: "POST", credentials: "include" }));
    expect(screen.queryByText(new RegExp(session.user.firstName))).toBeNull();
    expect(screen.getByText("Account")).toBeTruthy();
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("shares one account request across admin page navigation", async () => {
    vi.mocked(fetch).mockResolvedValue(response(hospitalSession));
    const view = show();
    await screen.findByText("Jane Doe");
    mocks.pathname = "/hospital-admin/patients";
    view.rerender(<AdminSessionProvider interfaceName="hospital_admin_web"><AdminSidebar /></AdminSessionProvider>);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Patients" }).getAttribute("aria-current")).toBe("page");
  });

  it("does not duplicate the account request in React strict mode", async () => {
    vi.mocked(fetch).mockResolvedValue(response(hospitalSession));
    render(<StrictMode><AdminSessionProvider interfaceName="hospital_admin_web"><AdminSidebar /></AdminSessionProvider></StrictMode>);
    await screen.findByText("Jane Doe");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

function pageRoutes(dir: string, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isDirectory()) return [];
    const path = join(dir, entry.name);
    const segment = entry.name.startsWith("(") ? "" : `/${entry.name}`;
    const route = prefix + segment;
    return [...(existsSync(join(path, "page.tsx")) ? [route] : []), ...pageRoutes(path, route)];
  });
}

it("only includes navigation items with real App Router pages", () => {
  const routes = pageRoutes(join(process.cwd(), "src/app"));
  for (const item of [...HOSPITAL_ADMIN_NAV, ...SYSTEM_ADMIN_NAV]) {
    expect(routes).toContain(item.href);
  }
});
