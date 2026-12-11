import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import useClinicalIdentity, { clearClinicalIdentity } from "./useClinicalIdentity";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
const originalFetch = globalThis.fetch;
const identity = {
  user: { id: "u", firstName: "Jane", lastName: "Doe", title: null },
  interface: "app",
  hospital: { id: "h", name: "Hospital" },
  role: "doctor",
  hospitals: [{ id: "h", name: "Hospital", roles: ["doctor"] }],
};

afterEach(() => {
  cleanup();
  clearClinicalIdentity();
  globalThis.fetch = originalFetch;
});

describe("clinical identity cache", () => {
  it("clears cached identity and ignores a request that resolves after clearing", async () => {
    let resolveOld!: (response: Response) => void;
    globalThis.fetch = vi.fn()
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveOld = resolve; }))
      .mockResolvedValueOnce(new Response(JSON.stringify(identity), { status: 200 }));
    const first = renderHook(() => useClinicalIdentity());
    first.unmount();
    clearClinicalIdentity();
    const second = renderHook(() => useClinicalIdentity());
    await waitFor(() => expect(second.result.current.snapshot.status).toBe("ready"));
    await act(async () => {
      resolveOld(new Response(JSON.stringify({ ...identity, user: { ...identity.user, firstName: "Stale" } }), { status: 200 }));
    });
    expect(second.result.current.snapshot).toMatchObject({ status: "ready", identity: { user: { firstName: "Jane" } } });
    act(() => clearClinicalIdentity());
    expect(second.result.current.snapshot.status).toBe("loading");
  });
});
