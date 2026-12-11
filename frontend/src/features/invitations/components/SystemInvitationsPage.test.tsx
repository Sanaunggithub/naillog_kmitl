import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api-client";
import SystemInvitationsPage from "./SystemInvitationsPage";
vi.mock("@/components/layouts/admin-sidebar", () => ({ AdminSidebar: () => null }));

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  router: { push: vi.fn(), replace: vi.fn() },
}));
vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api-client")>(),
  apiGet: mocks.get,
  apiPost: mocks.post,
}));
vi.mock("next/navigation", () => ({ useRouter: () => mocks.router, usePathname: () => "/system-admin/invitations" }));

const invitation = {
  id: "one", email: "admin@example.com", roles: ["hospital_admin"], status: "pending",
  sender: { id: "sender", name: "Root Admin" }, createdAt: "2026-01-01T00:00:00Z",
  expiresAt: "2026-01-08T00:00:00Z", acceptedAt: null, revokedAt: null,
  hospitalId: "h1", hospitalName: "Hospital A",
};
const hospitals = [
  { id: "h1", nameEn: "Hospital A", status: "active" },
  { id: "h2", nameEn: "Hospital B", status: "active" },
  { id: "h3", nameEn: "Closed Hospital", status: "deleted" },
];

function routeGet(path: string) {
  if (path.startsWith("/system-admin/hospitals")) return Promise.resolve({ items: hospitals, nextCursor: null });
  return Promise.resolve({ items: [invitation], nextCursor: null });
}
const invitationGets = () => mocks.get.mock.calls.filter(([path]) => String(path).startsWith("/system-admin/invitations"));

async function openForm() {
  const button = await screen.findByRole("button", { name: "Invite admin" });
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(button);
  fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "new@example.com" } });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockImplementation(routeGet);
  mocks.post.mockResolvedValue({});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("system invitations", () => {
  it("lists platform-wide invitations with hospital and paginates", async () => {
    mocks.get.mockResolvedValueOnce({ items: [invitation], nextCursor: "one" })
      .mockResolvedValueOnce({ items: [
        { ...invitation, id: "two", email: "sys@example.com", roles: ["system_admin"], hospitalId: null, hospitalName: null, status: "accepted" },
      ], nextCursor: null });
    render(<SystemInvitationsPage />);
    expect(await screen.findByText("admin@example.com")).toBeTruthy();
    expect(screen.getByText("Hospital A", { selector: "td" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText("sys@example.com")).toBeTruthy();
    expect(mocks.get).toHaveBeenLastCalledWith("/system-admin/invitations?cursor=one");
    expect(screen.getByText("Platform")).toBeTruthy();
    expect(screen.getByText("System admin", { selector: "td" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Resend/ })).toHaveLength(1);
  });

  it("invites a hospital admin to a selected active hospital", async () => {
    render(<SystemInvitationsPage />);
    await openForm();
    const select = await screen.findByLabelText("Hospital");
    await waitFor(() => expect((select as HTMLSelectElement).disabled).toBe(false));
    expect(within(select).queryByText("Closed Hospital")).toBeNull();
    fireEvent.change(select, { target: { value: "h2" } });
    fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/system-admin/invitations", {
      email: "new@example.com", roles: ["hospital_admin"], hospitalId: "h2",
    }));
    expect(await screen.findByText("Invitation sent successfully.")).toBeTruthy();
    expect(invitationGets()).toHaveLength(2);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("invites a system admin without a hospital", async () => {
    render(<SystemInvitationsPage />);
    await openForm();
    fireEvent.click(screen.getByRole("radio", { name: /System admin/ }));
    expect(screen.queryByLabelText("Hospital")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/system-admin/invitations", {
      email: "new@example.com", roles: ["system_admin"],
    }));
  });

  it("resends and confirms revocation before reloading", async () => {
    render(<SystemInvitationsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Resend invitation to admin@example.com" }));
    expect(await screen.findByText("Invitation resent successfully.")).toBeTruthy();
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const revoke = () => screen.getByRole("button", { name: "Revoke invitation to admin@example.com" }) as HTMLButtonElement;
    await waitFor(() => expect(revoke().disabled).toBe(false));
    fireEvent.click(revoke());
    expect(mocks.post).toHaveBeenCalledTimes(1);
    fireEvent.click(revoke());
    expect(await screen.findByText("Invitation revoked successfully.")).toBeTruthy();
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(mocks.post).toHaveBeenNthCalledWith(1, "/system-admin/invitations/one/resend", {});
    expect(mocks.post).toHaveBeenNthCalledWith(2, "/system-admin/invitations/one/revoke", {});
  });

  it.each([
    [409, "ALREADY_HAS_ROLES", "This person already has this role."],
    [409, "ALREADY_MEMBER", "This person already belongs to this hospital. Assign the role on the Users & admin roles page."],
    [404, undefined, "The selected hospital or invitation no longer exists."],
    [400, undefined, "Email is invalid"],
  ])("shows an actionable error for status %s code %s", async (status, code, message) => {
    mocks.post.mockRejectedValue(new ApiClientError("Email is invalid", "validation", status, code));
    render(<SystemInvitationsPage />);
    await openForm();
    await waitFor(() => expect((screen.getByLabelText("Hospital") as HTMLSelectElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
    expect((await within(screen.getByRole("dialog")).findByRole("alert")).textContent).toBe(message);
  });

  it("redirects 401 to the system admin login", async () => {
    mocks.get.mockRejectedValue(new ApiClientError("Unauthorized", "unauthorized", 401));
    render(<SystemInvitationsPage />);
    await waitFor(() => expect(mocks.router.replace).toHaveBeenCalledWith("/system-admin"));
  });

  it("renders empty and retryable list error states", async () => {
    mocks.get.mockRejectedValueOnce(new ApiClientError("Network error", "network"))
      .mockResolvedValueOnce({ items: [], nextCursor: null });
    render(<SystemInvitationsPage />);
    expect(await screen.findByText(/Network error/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No invitations yet.")).toBeTruthy();
  });
});
