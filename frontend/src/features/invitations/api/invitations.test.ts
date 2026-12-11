import { beforeEach, describe, expect, it, vi } from "vitest";
import { listInvitations, sendInvitation, resendInvitation, revokeInvitation } from "./invitations";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiGet: mocks.get, apiPost: mocks.post }));

beforeEach(() => vi.clearAllMocks());

describe("hospital invitation API", () => {
  it("requests the first and cursor pages", async () => {
    await listInvitations();
    await listInvitations("cursor+1");
    expect(mocks.get).toHaveBeenNthCalledWith(1, "/hospital-admin/invitations");
    expect(mocks.get).toHaveBeenNthCalledWith(2, "/hospital-admin/invitations?cursor=cursor%2B1");
  });

  it("sends the exact payload and uses POST for pending actions", async () => {
    const input = { email: "doctor@example.com", roles: ["doctor"] as const, message: "Welcome" };
    await sendInvitation({ ...input, roles: [...input.roles] });
    await resendInvitation("id/1");
    await revokeInvitation("id/1");
    expect(mocks.post).toHaveBeenNthCalledWith(1, "/hospital-admin/invitations", input);
    expect(mocks.post).toHaveBeenNthCalledWith(2, "/hospital-admin/invitations/id%2F1/resend", {});
    expect(mocks.post).toHaveBeenNthCalledWith(3, "/hospital-admin/invitations/id%2F1/revoke", {});
  });
});
