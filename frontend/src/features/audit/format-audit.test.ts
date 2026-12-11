import { describe, expect, it } from "vitest";
import { actionDisplay, isChangeEvent, matchesCategory } from "./format-audit";
import type { AuditEntry } from "./api/hospital-audit";

const entry: AuditEntry = {
  id: "1", occurredAt: "2026-10-27T17:00:00Z", userId: null, role: null, hospitalId: "h",
  sessionId: null, action: "UPDATED", itemType: "note", itemId: "n", patientId: "p",
  changes: null, interface: null, device: null, ipAddress: null,
};

describe("audit formatting", () => {
  it("maps actions to hospital wording and colours", () => {
    expect(actionDisplay("UPDATED", "note").label).toBe("Edited");
    expect(actionDisplay("ROLE_ADDED", "user").kind).toContain("bg-[#e5f0ff]");
  });
  it("excludes non-change events and categorizes item types", () => {
    expect(isChangeEvent({ ...entry, action: "LOGIN" })).toBe(false);
    expect(isChangeEvent({ ...entry, action: "EXPORT" })).toBe(false);
    expect(isChangeEvent(entry)).toBe(true);
    expect(matchesCategory(entry, "Logs, photos & notes")).toBe(true);
    expect(matchesCategory(entry, "Patients")).toBe(false);
  });
});
