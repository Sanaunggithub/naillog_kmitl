import { describe, expect, it } from "vitest";
import { backupFolder, formatBackupDate, formatBytes, formatDuration } from "./format";

describe("backup formatting", () => {
  it("formats decimal byte strings", () => {
    expect(formatBytes(null)).toBe("—");
    expect(formatBytes("512")).toBe("512 B");
    expect(formatBytes("1536")).toBe("1.5 KB");
    expect(formatBytes("442381631488")).toBe("412.0 GB");
    expect(formatBytes("not-a-number")).toBe("—");
  });

  it("formats durations", () => {
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(42_000)).toBe("42s");
    expect(formatDuration(125_000)).toBe("2m 5s");
    expect(formatDuration(3_900_000)).toBe("1h 5m");
  });

  it("shows dates in Asia/Bangkok", () => {
    expect(formatBackupDate("2026-10-27T19:41:00Z")).toBe("28 Oct 2026, 02:41");
    expect(formatBackupDate(null)).toBe("—");
  });

  it("reads the run folder from artifact locations", () => {
    expect(
      backupFolder([
        { storageLocation: "2026-12-12_21-28-36_b56f4669/database.dump" },
        { storageLocation: "2026-12-12_21-28-36_b56f4669/objects" },
      ]),
    ).toBe("2026-12-12_21-28-36_b56f4669");
    expect(backupFolder([{ storageLocation: null }, { storageLocation: ".incomplete/2026-12-12_03-00-01_9c1e2d40/objects" }])).toBe(
      ".incomplete/2026-12-12_03-00-01_9c1e2d40",
    );
    expect(backupFolder([{ storageLocation: "b56f4669-3d18-4c85-b77e-24cc197dfc7d/database.dump" }])).toBe(
      "b56f4669-3d18-4c85-b77e-24cc197dfc7d",
    );
    expect(backupFolder([{ storageLocation: null }])).toBeNull();
    expect(backupFolder([])).toBeNull();
  });
});

