import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  listSystemInvitations,
  resendSystemInvitation,
  revokeSystemInvitation,
  sendSystemInvitation,
} from "./system-invitations";

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiGet: mocks.get, apiPost: mocks.post }));

beforeEach(() => vi.clearAllMocks());

describe("system invitation API", () => {
  it("requests the first and cursor pages", async () => {
    await listSystemInvitations();
    await listSystemInvitations("cursor+1");
    expect(mocks.get).toHaveBeenNthCalledWith(1, "/system-admin/invitations");
    expect(mocks.get).toHaveBeenNthCalledWith(2, "/system-admin/invitations?cursor=cursor%2B1");
  });

  it("sends exact payloads and uses POST for pending actions", async () => {
    await sendSystemInvitation({ email: "a@example.com", roles: ["system_admin"] });
    await sendSystemInvitation({ email: "b@example.com", roles: ["hospital_admin"], hospitalId: "h1" });
    await resendSystemInvitation("id/1");
    await revokeSystemInvitation("id/1");
    expect(mocks.post).toHaveBeenNthCalledWith(1, "/system-admin/invitations", { email: "a@example.com", roles: ["system_admin"] });
    expect(mocks.post).toHaveBeenNthCalledWith(2, "/system-admin/invitations", { email: "b@example.com", roles: ["hospital_admin"], hospitalId: "h1" });
    expect(mocks.post).toHaveBeenNthCalledWith(3, "/system-admin/invitations/id%2F1/resend", {});
    expect(mocks.post).toHaveBeenNthCalledWith(4, "/system-admin/invitations/id%2F1/revoke", {});
  });
});
