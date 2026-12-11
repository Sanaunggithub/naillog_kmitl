import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminSidebar } from "./admin-sidebar";
import { SystemAdminSessionProvider } from "@/features/auth/components/SystemAdminSessionProvider";

const mocks = vi.hoisted(() => ({
  apiPost: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("@/lib/api-client", () => ({
  apiPost: mocks.apiPost,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: mocks.refresh,
    replace: mocks.replace,
  }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("System admin sidebar account", () => {
  it("shows the authenticated account and revokes its session on logout", async () => {
    mocks.apiPost.mockResolvedValue({ success: true });

    render(
      <SystemAdminSessionProvider
        account={{
          displayName: "System Administrator",
          email: "sysadmin@naillog.test",
          initials: "SA",
        }}
      >
        <AdminSidebar
          activeHref="/system-admin/hospitals"
          navItems={[
            {
              label: "Hospitals",
              href: "/system-admin/hospitals",
              icon: "hospitals",
            },
          ]}
          profileEmail="wrong@example.test"
          profileInitials="XX"
          profileName="Wrong User"
          sectionLabel="System admin"
          workspaceName="Naillog platform"
        />
      </SystemAdminSessionProvider>,
    );

    expect(screen.getByText("System Administrator")).toBeTruthy();
    expect(screen.getByText("sysadmin@naillog.test")).toBeTruthy();
    expect(screen.queryByText("Wrong User")).toBeNull();
    expect(screen.getByText("SA")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Log out" }));

    await waitFor(() => {
      expect(mocks.apiPost).toHaveBeenCalledWith("/auth/logout", {});
      expect(mocks.replace).toHaveBeenCalledWith("/system-admin");
      expect(mocks.refresh).toHaveBeenCalled();
    });
  });
});

describe("Hospital admin sidebar account", () => {
  it("revokes the session and returns to the hospital-admin login on logout", async () => {
    mocks.apiPost.mockResolvedValue({ success: true });

    render(
      <AdminSidebar
        activeHref="/hospital-admin/users"
        navItems={[
          { label: "Users", href: "/hospital-admin/users", icon: "users" },
        ]}
        profileInitials="AS"
        profileName="Anong Suk"
        sectionLabel="Hospital admin"
        workspaceName="Riverside Hospital"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Log out" }));

    await waitFor(() => {
      expect(mocks.apiPost).toHaveBeenCalledWith("/auth/logout", {});
      expect(mocks.replace).toHaveBeenCalledWith("/hospital-admin");
      expect(mocks.refresh).toHaveBeenCalled();
    });
  });
});
