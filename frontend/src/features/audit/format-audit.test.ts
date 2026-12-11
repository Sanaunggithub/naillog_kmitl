import { describe, expect, it } from "vitest";
import { actionDisplay, changeSummary, formatWhen, isChangeEvent, itemText, matchesCategory } from "./format-audit";
import type { AuditEntry } from "./api/hospital-audit";

const entry: AuditEntry = {
  id: "1", occurredAt: "2026-10-27T17:00:00Z", userId: null, role: null, hospitalId: "h",
  sessionId: null, action: "UPDATED", itemType: "note", itemId: "n", patientId: "p",
  changes: null, interface: null, device: null, ipAddress: null,
};

describe("audit formatting", () => {
  it("formats Bangkok dates across midnight", () => {
    expect(formatWhen("2026-10-27T16:59:00Z")).toBe("27 Oct 2026, 23:59");
    expect(formatWhen("2026-10-27T17:00:00Z")).toBe("28 Oct 2026, 00:00");
  });
  it("maps actions and items without inventing target names", () => {
    expect(actionDisplay("UPDATED", "note").label).toBe("Edited");
    expect(actionDisplay("ROLE_ADDED", "user").kind).toContain("bg-[#e5f0ff]");
    expect(itemText(entry)).toBe("Note · n");
    expect(itemText({ ...entry, itemType: "invitation", changes: { email: "doctor@example.com" } })).toBe("doctor@example.com");
    expect(itemText({ ...entry, itemType: "hospital", itemId: "h" }, "Hospital A")).toBe("Hospital A");
  });
  it("formats diffs, roles, blanks, metadata and redactions as plain text", () => {
    expect(changeSummary({ roles: { old: ["doctor"], new: ["doctor", "hospital_staff"] }, phone: { old: null, new: "+66" }, secret: { old: "[redacted]", new: "" } }))
      .toBe("Roles: Doctor -> Doctor, Hospital staff; Phone: - -> +66; Secret: (hidden) -> -");
    expect(changeSummary({ roles: ["doctor"], text: "<img>" })).toBe("Roles: Doctor; Text: <img>");
    expect(changeSummary(null)).toBe("-");
  });
  it("excludes non-change events and categorizes item types", () => {
    expect(isChangeEvent({ ...entry, action: "LOGIN" })).toBe(false);
    expect(isChangeEvent({ ...entry, action: "EXPORT" })).toBe(false);
    expect(isChangeEvent(entry)).toBe(true);
    expect(matchesCategory(entry, "Logs, photos & notes")).toBe(true);
    expect(matchesCategory(entry, "Patients")).toBe(false);
  });
});
