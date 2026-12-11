import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api-client";
import HospitalUsersPage from "./HospitalUsersPage";

const mocks = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), post: vi.fn(), del: vi.fn(), push: vi.fn(), replace: vi.fn() }));
const router = { push: mocks.push, replace: mocks.replace };
vi.mock("@/lib/api-client", async (original) => ({ ...await original<typeof import("@/lib/api-client")>(), apiGet: mocks.get, apiPatch: mocks.patch, apiPost: mocks.post, apiDelete: mocks.del }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/components/layouts/admin-sidebar", () => ({ AdminSidebar: () => null }));

const user = { id: "user-1", firstName: "Mali", lastName: "Doctor", title: null, email: "mali@example.com", roles: ["doctor"], status: "active", lastLoginAt: null, cursorId: "cursor-1" };
const detail = { ...user, emailAtThisHospital: user.email, gender: null, phoneNumber: null, identityDocumentType: null, otherHospitalMembershipCount: 2 };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockImplementation(async (path: string) => path === "/hospital-admin/users/user-1" ? detail : { items: [user], nextCursor: "cursor-1" });
  mocks.patch.mockResolvedValue(detail); mocks.post.mockResolvedValue({}); mocks.del.mockResolvedValue({});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("hospital users (BR-03/04/05)", () => {
  it("loads, searches, filters, pages and opens the existing invitation flow", async () => {
    render(<HospitalUsersPage />);
    expect(await screen.findByText("mali@example.com")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search users"), { target: { value: "Mali" } });
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith(expect.stringContaining("search=Mali")));
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "doctor" } });
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "active" } });
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith(expect.stringContaining("role=doctor&status=active")));
    await waitFor(() => expect(screen.getByText("Load more").hasAttribute("disabled")).toBe(false));
    fireEvent.click(await screen.findByText("Load more"));
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith(expect.stringContaining("cursor=cursor-1")));
    fireEvent.click(screen.getByText("Invite user"));
    expect(mocks.push).toHaveBeenCalledWith("/hospital-admin/invitations?invite=1");
  });

  it("loads detail and updates the current-hospital profile", async () => {
    render(<HospitalUsersPage />);
    fireEvent.click(await screen.findByText("Manage"));
    expect(await screen.findByText("Other hospital memberships: 2")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("First name"), { target: { value: "New" } });
    fireEvent.click(screen.getByText("Save changes"));
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith("/hospital-admin/users/user-1", expect.objectContaining({ firstName: "New", emailAtThisHospital: "mali@example.com" })));
    expect(await screen.findByText("User updated successfully.")).toBeTruthy();
  });

  it("adds a role and confirms removal of a final role", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<HospitalUsersPage />);
    fireEvent.click(await screen.findByText("Manage"));
    await screen.findByText("Other hospital memberships: 2");
    fireEvent.change(screen.getByLabelText("Role to add"), { target: { value: "hospital_staff" } });
    fireEvent.click(screen.getByText("Add role"));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/hospital-admin/users/user-1/roles", { role: "hospital_staff" }));
    await waitFor(() => expect(screen.getByText("Role added successfully.")).toBeTruthy());
    fireEvent.click(screen.getByText("Remove Doctor"));
    await waitFor(() => expect(mocks.del).toHaveBeenCalledWith("/hospital-admin/users/user-1/roles/doctor", { confirm: true }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("lose access to this hospital's patients"));
    expect(await screen.findByText("Role removed successfully.")).toBeTruthy();
  });

  it.each([
    ["LAST_HOSPITAL_ADMIN", "A hospital must keep at least one hospital admin"],
    ["CANNOT_REMOVE_OWN_ADMIN", "You cannot remove your own hospital admin role"],
    ["IDENTIFIER_IN_USE", "A value is already in use"],
    ["DUPLICATE_IDENTIFIER", "A value is already in use"],
    ["USER_NOT_ACTIVE", "A value is already in use"],
    ["ROLE_REMOVAL_CONFIRMATION_REQUIRED", "A value is already in use"],
  ])("shows %s without exposing another account", async (code, message) => {
    mocks.patch.mockRejectedValue(new ApiClientError("A value is already in use", "http", 409, code));
    render(<HospitalUsersPage />);
    fireEvent.click(await screen.findByText("Manage"));
    await screen.findByText("Other hospital memberships: 2");
    fireEvent.click(screen.getByText("Save changes"));
    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toHaveProperty("textContent", message);
  });

  it.each([
    ["LAST_HOSPITAL_ADMIN", "A hospital must keep at least one hospital admin"],
    ["CANNOT_REMOVE_OWN_ADMIN", "You cannot remove your own hospital admin role"],
    ["ROLE_REMOVAL_CONFIRMATION_REQUIRED", "Confirm ending this membership"],
  ])("shows %s when removing a role", async (code, message) => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    mocks.get.mockImplementation(async (path: string) => path === "/hospital-admin/users/user-1" ? { ...detail, roles: ["hospital_admin", "doctor"] } : { items: [user], nextCursor: null });
    mocks.del.mockRejectedValue(new ApiClientError("Confirm ending this membership", "http", 409, code));
    render(<HospitalUsersPage />);
    fireEvent.click(await screen.findByText("Manage"));
    fireEvent.click(await screen.findByText("Remove Hospital admin"));
    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toHaveProperty("textContent", message);
    expect(mocks.del).toHaveBeenCalledWith("/hospital-admin/users/user-1/roles/hospital_admin", {});
  });

  it("does not remove the last role when confirmation is cancelled", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<HospitalUsersPage />);
    fireEvent.click(await screen.findByText("Manage"));
    fireEvent.click(await screen.findByText("Remove Doctor"));
    expect(mocks.del).not.toHaveBeenCalled();
  });

  it("shows field validation errors", async () => {
    mocks.patch.mockRejectedValue(new ApiClientError("firstName must be longer", "validation", 400, undefined, ["firstName must be longer"]));
    render(<HospitalUsersPage />);
    fireEvent.click(await screen.findByText("Manage"));
    await screen.findByText("Other hospital memberships: 2");
    fireEvent.click(screen.getByText("Save changes"));
    await waitFor(() => expect(screen.getByLabelText(/First name/).getAttribute("aria-invalid")).toBe("true"));
  });
  it("maps backend phone validation messages to the phone field", async () => {
    mocks.patch.mockRejectedValue(new ApiClientError("Phone number is invalid", "validation", 400));
    render(<HospitalUsersPage />);
    fireEvent.click(await screen.findByText("Manage"));
    await screen.findByText("Other hospital memberships: 2");
    fireEvent.click(screen.getByText("Save changes"));
    await waitFor(() => expect(screen.getByLabelText(/Phone number/).getAttribute("aria-invalid")).toBe("true"));
  });

  it.each([401, 403])("handles list status %s", async (status) => {
    mocks.get.mockRejectedValue(new ApiClientError("Denied", "unauthorized", status));
    render(<HospitalUsersPage />);
    expect(await screen.findByRole("alert")).toBeTruthy();
    if (status === 401) expect(mocks.replace).toHaveBeenCalledWith("/hospital-admin");
    else expect(screen.getByText(/permission to manage hospital users/)).toBeTruthy();
  });

  it("retries a failed list", async () => {
    mocks.get.mockRejectedValueOnce(new Error("offline"));
    render(<HospitalUsersPage />);
    fireEvent.click(await screen.findByText("Retry"));
    expect(await screen.findByText("mali@example.com")).toBeTruthy();
  });
  it("shows an empty state", async () => {
    mocks.get.mockResolvedValueOnce({ items: [], nextCursor: null });
    render(<HospitalUsersPage />);
    expect(await screen.findByText("No users match your filters.")).toBeTruthy();
  });
  it.each([401, 403])("handles authorization status %s when saving", async (status) => {
    mocks.patch.mockRejectedValueOnce(new ApiClientError("Denied", "unauthorized", status));
    render(<HospitalUsersPage />);
    fireEvent.click(await screen.findByText("Manage"));
    await screen.findByText("Other hospital memberships: 2");
    fireEvent.click(screen.getByText("Save changes"));
    await screen.findByRole("alert");
    if (status === 401) expect(mocks.replace).toHaveBeenCalledWith("/hospital-admin");
    else expect(screen.getByText(/permission to manage hospital users/)).toBeTruthy();
    expect(screen.queryByText("mali@example.com")).toBeNull();
  });
});
