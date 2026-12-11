import { describe, expect, it } from "vitest";
import type { SystemAuditLog } from "@/features/audit/api/system-audit";
import { describeActor, describeDetails, describeTarget } from "./system-audit-describe";

const base: SystemAuditLog = {
  id: "1", occurredAt: "2026-12-11T14:05:20.206Z", userId: "u1", actorName: "Phone Myat",
  role: "system_admin", hospitalId: null, hospitalName: null, sessionId: null,
  action: "LOGIN", itemType: "session", itemId: "s1", targetLabel: null, patientId: null,
  changes: null, interface: "system_admin_web", device: null, ipAddress: null,
};
const log = (overrides: Partial<SystemAuditLog>): SystemAuditLog => ({ ...base, ...overrides });

describe("describeActor", () => {
  it("shows name and role, adding the hospital for hospital roles", () => {
    expect(describeActor(base)).toEqual({ name: "Phone Myat", context: "System admin" });
    expect(describeActor(log({ role: "hospital_admin", hospitalName: "Siriraj" })))
      .toEqual({ name: "Phone Myat", context: "Hospital admin · Siriraj" });
    expect(describeActor(log({ userId: null, actorName: null, role: null })))
      .toEqual({ name: "System", context: "Automatic" });
    expect(describeActor(log({ actorName: null })).name).toBe("Unknown user");
    expect(describeActor(log({ action: "LOGIN_FAILED", role: null })))
      .toEqual({ name: "Phone Myat", context: "Not signed in" });
  });
});

describe("describeTarget", () => {
  it("uses readable labels instead of IDs", () => {
    expect(describeTarget(base)).toBe("Sign-in · System admin web");
    expect(describeTarget(log({ itemType: "user", targetLabel: "Somchai Jaidee" }))).toBe("User · Somchai Jaidee");
    expect(describeTarget(log({ itemType: "invitation", targetLabel: "a@kmitl.ac.th" }))).toBe("Invitation · a@kmitl.ac.th");
    expect(describeTarget(log({ itemType: "backup", changes: { backupType: "full" } }))).toBe("Backup · Full backup");
    expect(describeTarget(log({ itemType: "hospital", itemId: "h1", targetLabel: null }))).toBe("Hospital · Unknown or removed");
    expect(describeTarget(log({ itemType: "patient", patientId: "p1", itemId: "p1" }))).toBe("Clinical record");
  });
});

describe("describeDetails", () => {
  it("describes the actions seen in practice as sentences", () => {
    expect(describeDetails(base)).toBe("Signed in to the System admin web.");
    expect(describeDetails(log({ action: "ROLE_ADDED", itemType: "user", targetLabel: "Somchai Jaidee", changes: { role: "system_admin", emailAddressId: "08612735-001d-43a2-bccc-23c3217f92cd" } })))
      .toBe("Gave the System admin role to Somchai Jaidee.");
    expect(describeDetails(log({ action: "ROLE_ADDED", itemType: "user", targetLabel: "Somchai Jaidee", hospitalName: "Siriraj", changes: { role: "hospital_admin" } })))
      .toBe("Gave the Hospital admin role to Somchai Jaidee at Siriraj.");
    expect(describeDetails(log({ action: "INVITATION_SENT", itemType: "invitation", hospitalName: "Siriraj", changes: { email: "67011642@kmitl.ac.th", roles: ["hospital_admin"], expiresAt: "2026-12-18T14:05:20.206Z" } })))
      .toBe("Invited 67011642@kmitl.ac.th as Hospital admin at Siriraj. The link expires on 18 Dec 2026.");
    expect(describeDetails(log({ action: "INVITATION_ACCEPTED", role: "hospital_admin", hospitalName: "Siriraj", changes: { roles: ["hospital_admin"], acceptedAt: "2026-12-11T14:14:35.512Z" } })))
      .toBe("Accepted the invitation and joined as Hospital admin at Siriraj.");
    expect(describeDetails(log({ action: "BACKUP_STARTED", itemType: "backup", changes: { backupType: "full", triggerType: "on_demand" } })))
      .toBe("Started a full backup on demand.");
    expect(describeDetails(log({ action: "UPDATED", itemType: "hospital", changes: { old: { nameEn: "B", address: "Nonthaburi" }, new: { nameEn: "B", address: "Nontha Buri" } } })))
      .toBe('Changed address from "Nonthaburi" to "Nontha Buri".');
    expect(describeDetails(log({ action: "SOFT_DELETED", itemType: "hospital", changes: { old: { nameEn: "Test Hospital", status: "active" }, new: { status: "deleted", reason: null } } })))
      .toBe('Deleted hospital "Test Hospital".');
    expect(describeDetails(log({ action: "EXPORT", itemType: "audit_log", changes: { rowCount: 43, filters: {} } })))
      .toBe("Exported 43 audit events to CSV.");
    expect(describeDetails(log({ action: "LOGIN_FAILED", itemType: "authentication", interface: "hospital_admin_web", changes: { identifierHash: "abc" } })))
      .toBe("A sign-in attempt on the Hospital admin web failed.");
  });

  it("handles per-field diffs and never prints JSON or internal IDs", () => {
    const detail = describeDetails(log({ action: "PASSWORD_RESET_REQUESTED", changes: { channel: "email", userId: "08612735-001d-43a2-bccc-23c3217f92cd" } }));
    expect(detail).toBe("Requested a password reset email.");
    const generic = describeDetails(log({ action: "SOMETHING_NEW", itemType: "user", changes: { firstName: { old: "A", new: "B" }, hospitalId: { old: null, new: "x" } } }));
    expect(generic).toBe('Changed first name from "A" to "B".');
    expect(generic).not.toMatch(/[{}]/);
  });

  it("hides clinical details from system admins", () => {
    const detail = describeDetails(log({ action: "UPDATED", itemType: "patient", patientId: "p1", hospitalName: "Siriraj", changes: { diagnosis: "secret" } }));
    expect(detail).toBe("Updated a clinical record at Siriraj. Record details are hidden from system admins.");
  });
});
