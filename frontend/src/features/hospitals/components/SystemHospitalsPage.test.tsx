import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SystemHospitalsPage from "./SystemHospitalsPage";
vi.mock("@/components/layouts/admin-sidebar", () => ({ AdminSidebar: () => null }));

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() },
}));

vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api-client")>(),
  apiGet: mocks.get,
  apiPost: mocks.post,
  apiPatch: mocks.patch,
  apiDelete: mocks.delete,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => mocks.router,
  usePathname: () => "/system-admin/hospitals",
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.post.mockResolvedValue({});
  mocks.patch.mockResolvedValue({});
  mocks.delete.mockResolvedValue({ id: "hospital-active", status: "deleted" });
  mocks.get.mockResolvedValue({
    items: [
      {
        id: "hospital-active",
        nameEn: "Bangkok General",
        address: "123 Bangkok Road",
        phoneNumber: "+6621234567",
        status: "active",
        counts: {
          hospitalAdmins: 2,
          doctors: 4,
          staff: 3,
          patients: 128,
        },
      },
      {
        id: "hospital-deleted",
        nameEn: "Former Clinic",
        address: "456 Old Road",
        phoneNumber: "+66 2 765 4321",
        status: "deleted",
        counts: {
          hospitalAdmins: 0,
          doctors: 1,
          staff: 1,
          patients: 12,
        },
      },
    ],
    nextCursor: null,
  });
});

afterEach(() => cleanup());

describe("system hospitals page", () => {
  it("loads hospitals from the system-admin API and excludes deleted hospitals by default", async () => {
    render(<SystemHospitalsPage />);

    expect(await screen.findByText("Bangkok General")).toBeTruthy();
    expect(screen.queryByText("Former Clinic")).toBeNull();
    expect(screen.getByText("1 active hospitals")).toBeTruthy();
    expect(mocks.get).toHaveBeenCalledWith("/system-admin/hospitals?limit=100");
  });

  it("shows deleted hospitals when requested and filters locally", async () => {
    mocks.get
      .mockResolvedValueOnce({
        items: [
          {
            id: "hospital-active",
            nameEn: "Bangkok General",
            address: "123 Bangkok Road",
            phoneNumber: "+6621234567",
            status: "active",
            counts: { hospitalAdmins: 2, doctors: 4, staff: 3, patients: 128 },
          },
        ],
        nextCursor: "hospital-active",
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: "hospital-deleted",
            nameEn: "Former Clinic",
            address: "456 Old Road",
            phoneNumber: "+66 2 765 4321",
            status: "deleted",
            counts: { hospitalAdmins: 0, doctors: 1, staff: 1, patients: 12 },
          },
        ],
        nextCursor: null,
      });
    render(<SystemHospitalsPage />);

    await screen.findByText("Bangkok General");
    expect(mocks.get).toHaveBeenLastCalledWith(
      "/system-admin/hospitals?limit=100&cursor=hospital-active",
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Show deleted hospitals" }));

    expect(screen.getByText("Former Clinic")).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search hospitals" }), {
      target: { value: "Bangkok" },
    });
    expect(screen.getByText("Bangkok General")).toBeTruthy();
    expect(screen.queryByText("Former Clinic")).toBeNull();
  });

  it("creates a hospital and reloads the list", async () => {
    render(<SystemHospitalsPage />);
    await screen.findByText("Bangkok General");

    fireEvent.click(screen.getByRole("button", { name: "New hospital" }));
    fireEvent.change(screen.getByLabelText("Hospital name"), {
      target: { value: "New Medical Center" },
    });
    fireEvent.change(screen.getByLabelText("Address"), {
      target: { value: "789 Sukhumvit Road" },
    });
    fireEvent.change(screen.getByLabelText("Phone number"), {
      target: { value: "+6623456789" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create hospital" }));

    expect(await screen.findByText("Hospital created successfully.")).toBeTruthy();
    expect(mocks.post).toHaveBeenCalledWith("/system-admin/hospitals", {
      nameEn: "New Medical Center",
      address: "789 Sukhumvit Road",
      phone: "+6623456789",
    });
    expect(mocks.get).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("edits a hospital through PATCH and reloads the list", async () => {
    render(<SystemHospitalsPage />);
    await screen.findByText("Bangkok General");

    fireEvent.click(screen.getByRole("button", { name: "Edit Bangkok General" }));
    fireEvent.change(screen.getByLabelText("Hospital name"), {
      target: { value: "Bangkok General Hospital" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Hospital updated successfully.")).toBeTruthy();
    expect(mocks.patch).toHaveBeenCalledWith(
      "/system-admin/hospitals/hospital-active",
      {
        nameEn: "Bangkok General Hospital",
        address: "123 Bangkok Road",
        phone: "+6621234567",
      },
    );
    expect(mocks.get).toHaveBeenCalledTimes(2);
  });

  it("uses a designed confirmation dialog before soft-deleting a hospital", async () => {
    render(<SystemHospitalsPage />);
    await screen.findByText("Bangkok General");

    fireEvent.click(screen.getByRole("button", { name: "Delete Bangkok General" }));
    expect(screen.getByRole("dialog", { name: "Delete hospital?" })).toBeTruthy();
    expect(screen.getByText(/This does not permanently erase its records/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(mocks.delete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Delete Bangkok General" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete hospital" }));
    expect(await screen.findByText("Hospital deleted successfully.")).toBeTruthy();
    expect(mocks.delete).toHaveBeenCalledWith(
      "/system-admin/hospitals/hospital-active",
    );
    expect(mocks.get).toHaveBeenCalledTimes(2);
  });
});
