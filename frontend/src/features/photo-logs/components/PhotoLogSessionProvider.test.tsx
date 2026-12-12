import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PhotoLogSessionProvider, usePhotoLogSession } from "./PhotoLogSessionProvider";

const NOW = new Date("2026-12-12T07:38:00.000Z");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.stubGlobal("URL", { ...URL, createObjectURL: () => "blob:photo", revokeObjectURL: () => {} });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function wrapper({ children }: { children: ReactNode }) {
  return <PhotoLogSessionProvider>{children}</PhotoLogSessionProvider>;
}

describe("PhotoLogSessionProvider", () => {
  it("dates gallery photos when they are added, not by the file's modified time", () => {
    const { result } = renderHook(() => usePhotoLogSession(), { wrapper });
    const oldFile = new File(["x"], "nail.jpg", {
      type: "image/jpeg",
      lastModified: new Date("2024-07-09T06:11:34.325Z").getTime(),
    });

    act(() => {
      result.current.addPhotos([oldFile], "left-hand", 1, "clinical", "Gallery");
    });

    expect(result.current.photos[0]?.takenAt).toBe(NOW.toISOString());
  });

  it("keeps an explicit camera capture time", () => {
    const { result } = renderHook(() => usePhotoLogSession(), { wrapper });
    const file = new File(["x"], "camera.jpg", { type: "image/jpeg" });

    act(() => {
      result.current.addPhotos([file], "left-hand", 1, "clinical", "Camera", "2026-12-12T07:30:00.000Z");
    });

    expect(result.current.photos[0]?.takenAt).toBe("2026-12-12T07:30:00.000Z");
  });
});
