import { describe, expect, it } from "vitest";
import type { AuditEntry } from "./api/hospital-audit";
import { describeDetails } from "./hospital-audit-describe";

const exportEntry: AuditEntry = {
  id: "1", occurredAt: "2026-12-10T03:00:00Z", userId: "u1", role: "hospital_admin", hospitalId: "h1",
  sessionId: "s1", action: "EXPORT", itemType: "patient", itemId: "p1", patientId: "p1",
  changes: { kind: "photo_export", format: "zip", photoCount: 4, from: "2026-09-01", to: "2026-10-31", photoIds: ["a", "b", "c", "d"] },
  interface: "hospital_admin_web", device: null, ipAddress: null, targetLabel: "Somchai Ruangrit",
};

describe("hospital audit photo export details", () => {
  it("describes a photo ZIP export with its count and period", () => {
    expect(describeDetails(exportEntry, "Hospital A"))
      .toBe("Exported 4 photos of Somchai Ruangrit taken 2026-09-01 to 2026-10-31 as a ZIP.");
    expect(describeDetails({ ...exportEntry, changes: { kind: "photo_export", photoCount: 1 } }, "Hospital A"))
      .toBe("Exported 1 photo of Somchai Ruangrit as a ZIP.");
  });
});
