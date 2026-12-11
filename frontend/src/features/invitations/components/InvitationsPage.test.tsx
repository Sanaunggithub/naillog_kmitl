import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api-client";
import InvitationsPage from "./InvitationsPage";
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
vi.mock("next/navigation", () => ({ useRouter: () => mocks.router }));

const invitation = {
  id: "one", email: "doctor@example.com", roles: ["doctor"], status: "pending",
  sender: { id: "sender", name: "Admin A" }, createdAt: "2026-01-01T00:00:00Z",
  expiresAt: "2026-01-08T00:00:00Z", acceptedAt: null, revokedAt: null,
  hospitalId: "hospital", hospitalName: "Hospital A",
};

function showPage() {
  render(<InvitationsPage hospitalName="Hospital A" />);
}

async function openForm() {
  const button = await screen.findByRole("button", { name: "Invite user" });
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(button);
  fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "new@example.com" } });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockResolvedValue({ items: [invitation], nextCursor: null });
  mocks.post.mockResolvedValue({});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("hospital invitations", () => {
  it("shows all statuses and paginates", async () => {
    mocks.get.mockResolvedValueOnce({ items: [invitation], nextCursor: "one" })
      .mockResolvedValueOnce({ items: [
        { ...invitation, id: "two", email: "accepted@example.com", status: "accepted" },
        { ...invitation, id: "three", email: "expired@example.com", status: "expired" },
        { ...invitation, id: "four", email: "revoked@example.com", status: "revoked" },
      ], nextCursor: null });
    showPage();
    expect(await screen.findByText("doctor@example.com")).toBeTruthy();
    expect(screen.getByText("Admin A", { selector: "td" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText("accepted@example.com")).toBeTruthy();
    expect(mocks.get).toHaveBeenLastCalledWith("/hospital-admin/invitations?cursor=one");
    expect(screen.getAllByRole("button", { name: "Resend" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Revoke" })).toHaveLength(1);
    expect(screen.getByText("expired")).toBeTruthy();
    expect(screen.getByText("revoked")).toBeTruthy();
  });

  it("sends selected lowercase roles and reloads", async () => {
    showPage();
    await openForm();
    fireEvent.click(screen.getByRole("checkbox", { name: /Hospital admin/ }));
    fireEvent.change(screen.getByLabelText("Message (optional)"), { target: { value: "Welcome" } });
    fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith("/hospital-admin/invitations", {
      email: "new@example.com", roles: ["doctor", "hospital_admin"], message: "Welcome",
    }));
    expect(await screen.findByText("Invitation sent successfully.")).toBeTruthy();
    expect(mocks.get).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("resends and confirms revocation before reloading", async () => {
    showPage();
    fireEvent.click(await screen.findByRole("button", { name: "Resend" }));
    expect(await screen.findByText("Invitation resent successfully.")).toBeTruthy();
    await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(2));
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await waitFor(() => expect((screen.getByRole("button", { name: "Revoke" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
    expect(mocks.post).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
    expect(await screen.findByText("Invitation revoked successfully.")).toBeTruthy();
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(mocks.post).toHaveBeenNthCalledWith(1, "/hospital-admin/invitations/one/resend", {});
    expect(mocks.post).toHaveBeenNthCalledWith(2, "/hospital-admin/invitations/one/revoke", {});
    expect(mocks.get).toHaveBeenCalledTimes(3);
  });

  it.each([
    [409, "ALREADY_HAS_ROLES", "This person already has these roles here"],
    [409, "ALREADY_MEMBER", "This person already belongs to this hospital. Change their roles on the Users page."],
    [400, undefined, "Email is invalid"],
    [422, undefined, "Email is invalid"],
    [403, undefined, "You do not have permission to manage invitations."],
  ])("shows an actionable error for status %s code %s", async (status, code, message) => {
    mocks.post.mockRejectedValue(new ApiClientError("Email is invalid", status === 403 ? "unauthorized" : "validation", status, code));
    showPage();
    await openForm();
    fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));
    expect((await within(screen.getByRole("dialog")).findByRole("alert")).textContent).toBe(message);
    expect(mocks.get).toHaveBeenCalledTimes(1);
    if (status === 403) expect(mocks.router.replace).not.toHaveBeenCalled();
  });

  it("redirects 401 to login but does not redirect 403", async () => {
    mocks.get.mockRejectedValue(new ApiClientError("Unauthorized", "unauthorized", 401));
    showPage();
    await waitFor(() => expect(mocks.router.replace).toHaveBeenCalledWith("/hospital-admin"));
  });

  it("renders empty and retryable list error states", async () => {
    mocks.get.mockRejectedValueOnce(new ApiClientError("Network error", "network"))
      .mockResolvedValueOnce({ items: [], nextCursor: null });
    showPage();
    expect(await screen.findByText(/Network error/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No invitations yet.")).toBeTruthy();
  });
});
