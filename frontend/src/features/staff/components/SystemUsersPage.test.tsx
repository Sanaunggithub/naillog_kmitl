import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SystemAdminUser } from "@/features/staff/api/system-users";
import SystemUsersPage from "./SystemUsersPage";
vi.mock("@/components/layouts/admin-sidebar", () => ({ AdminSidebar: () => null }));

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() },
}));

vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api-client")>(),
  apiGet: mocks.get,
  apiPost: mocks.post,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => mocks.router,
  usePathname: () => "/system-admin/users",
}));

const users: SystemAdminUser[] = [
  {
    id: "system-user",
    firstName: "Api",
    lastName: "Admin",
    title: null,
    status: "active",
    emails: [{ email: "api.admin@example.com", active: true }],
    systemAdmin: true,
    hospitals: [],
  },
  {
    id: "hospital-user",
    firstName: "Mali",
    lastName: "Doctor",
    title: "Dr.",
    status: "active",
    emails: [{ email: "mali@example.com", active: true }],
    systemAdmin: false,
    hospitals: [
      {
        id: "hospital-1",
        name: "Riverside Hospital",
        status: "active",
        membershipStatus: "active",
        roles: ["hospital_admin", "doctor"],
      },
    ],
  },
  {
    id: "disabled-user",
    firstName: "Former",
    lastName: "Member",
    title: null,
    status: "disabled",
    emails: [{ email: "former@example.com", active: false }],
    systemAdmin: false,
    hospitals: [],
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  let systemAdminAssigned = false;
  let hospitalAdminAssigned = false;
  mocks.get.mockImplementation(async (path: string) => {
    if (path.startsWith("/system-admin/hospitals?")) {
      return {
        items: [
          {
            id: "hospital-1",
            nameEn: "Riverside Hospital",
            address: "100 River Road",
            phoneNumber: "+6621234567",
            status: "active",
            counts: {
              hospitalAdmins: 1,
              doctors: 2,
              staff: 1,
              patients: 10,
            },
          },
          {
            id: "deleted-hospital",
            nameEn: "Closed Clinic",
            address: "Old Road",
            phoneNumber: "+6627654321",
            status: "deleted",
            counts: {
              hospitalAdmins: 0,
              doctors: 0,
              staff: 0,
              patients: 0,
            },
          },
        ],
        nextCursor: null,
      };
    }

    const currentUsers = users.map((user) => {
      if (user.id === "hospital-user" && systemAdminAssigned) {
        return { ...user, systemAdmin: true };
      }
      if (user.id === "system-user" && hospitalAdminAssigned) {
        return {
          ...user,
          hospitals: [
            {
              id: "hospital-1",
              name: "Riverside Hospital",
              status: "active",
              membershipStatus: "active",
              roles: ["hospital_admin"],
            },
          ],
        };
      }
      return user;
    });
    if (path.includes("search=ID-42")) {
      return { items: [currentUsers[2]], nextCursor: null };
    }
    if (path.includes("cursor=")) {
      return { items: [currentUsers[2]], nextCursor: null };
    }
    return { items: currentUsers.slice(0, 2), nextCursor: "hospital-user" };
  });
  mocks.post.mockImplementation(async (path: string) => {
    if (path.endsWith("/system-admin")) systemAdminAssigned = true;
    if (path.endsWith("/hospital-admin")) hospitalAdminAssigned = true;
    return {};
  });
});

afterEach(() => cleanup());

describe("system users page", () => {
  it("shows user details and roles from the system-admin users API", async () => {
    render(<SystemUsersPage />);

    expect(await screen.findByText("Api Admin")).toBeTruthy();
    expect(screen.getByText("api.admin@example.com")).toBeTruthy();
    expect(screen.getByText("Dr. Mali Doctor")).toBeTruthy();
    expect(screen.getByText("Riverside Hospital")).toBeTruthy();
    expect(screen.getByText(/Hospital admin, Doctor/)).toBeTruthy();
    expect(mocks.get).toHaveBeenCalledWith("/system-admin/users?limit=100");
    expect(mocks.get).toHaveBeenCalledWith(
      "/system-admin/users?limit=100&cursor=hospital-user",
    );

    fireEvent.click(screen.getByRole("button", { name: "Hospital admins" }));
    expect(screen.getByText("Dr. Mali Doctor")).toBeTruthy();
    expect(screen.queryByText("Api Admin")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Disabled" }));
    expect(screen.getByText("Former Member")).toBeTruthy();
    expect(screen.queryByText("Dr. Mali Doctor")).toBeNull();
    expect(screen.queryByText("Api Admin")).toBeNull();
  });

  it("uses the API search to find identifiers that are not exposed in user data", async () => {
    render(<SystemUsersPage />);
    await screen.findByText("Api Admin");

    fireEvent.change(screen.getByRole("searchbox", { name: "Search users" }), {
      target: { value: "ID-42" },
    });

    expect(await screen.findByText("Former Member")).toBeTruthy();
    expect(mocks.get).toHaveBeenCalledWith(
      "/system-admin/users?limit=100&search=ID-42",
    );
  });

  it("assigns the system-admin role from the invite dialog", async () => {
    render(<SystemUsersPage />);
    await screen.findByText("Api Admin");
    fireEvent.click(screen.getByRole("button", { name: "Invite admin" }));

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Assign system-admin role to Dr. Mali Doctor",
      }),
    );

    expect(await screen.findByText("Dr. Mali Doctor is now a system admin.")).toBeTruthy();
    expect(mocks.post).toHaveBeenCalledWith(
      "/system-admin/users/hospital-user/system-admin",
      { email: "mali@example.com" },
    );
    await waitFor(() => {
      expect(
        screen.queryByRole("button", {
          name: "Assign system-admin role to Dr. Mali Doctor",
        }),
      ).toBeNull();
    });
  });

  it("selects an active hospital and assigns the hospital-admin role", async () => {
    render(<SystemUsersPage />);
    await screen.findByText("Api Admin");
    fireEvent.click(screen.getByRole("button", { name: "Invite admin" }));

    const hospitalSelect = await screen.findByLabelText(
      "Hospital for hospital-admin role",
    );
    expect((hospitalSelect as HTMLSelectElement).value).toBe("hospital-1");
    expect(screen.queryByText("Closed Clinic")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Assign hospital-admin role to Api Admin",
      }),
    );

    expect(
      await screen.findByText(
        "Api Admin is now a hospital admin at Riverside Hospital.",
      ),
    ).toBeTruthy();
    expect(mocks.post).toHaveBeenCalledWith(
      "/system-admin/users/system-user/hospitals/hospital-1/hospital-admin",
      { email: "api.admin@example.com" },
    );
  });
});
