import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HospitalSwitcher } from "./hospital-switcher";

const mocks = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn(), assign: vi.fn() }));

vi.mock("@/lib/api-client", () => ({
  apiGet: mocks.apiGet,
  apiPost: mocks.apiPost,
}));

const me = {
  hospital: { id: "h1" },
  hospitals: [
    { id: "h1", name: "Riverside Hospital", roles: ["hospital_admin"] },
    { id: "h2", name: "Lakeside Hospital", roles: ["hospital_admin", "doctor"] },
    { id: "h3", name: "Clinic Only", roles: ["doctor"] },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("location", { ...window.location, pathname: "/hospital-admin/users", assign: mocks.assign });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("HospitalSwitcher", () => {
  it("lists only hospital-admin hospitals and switches the session", async () => {
    mocks.apiGet.mockResolvedValue(me);
    mocks.apiPost.mockResolvedValue(me);
    render(<HospitalSwitcher label="Switch hospital" />);

    fireEvent.click(screen.getByRole("button", { name: /Switch hospital/ }));

    expect(await screen.findByText("Lakeside Hospital")).toBeTruthy();
    expect(screen.queryByText("Clinic Only")).toBeNull();
    expect(screen.getByText("Current")).toBeTruthy();

    fireEvent.click(screen.getByText("Lakeside Hospital"));

    await waitFor(() =>
      expect(mocks.apiPost).toHaveBeenCalledWith("/auth/switch-context", { hospitalId: "h2" }),
    );
    expect(mocks.assign).toHaveBeenCalledWith("/hospital-admin/users");
  });

  it("explains when the admin has only one hospital", async () => {
    mocks.apiGet.mockResolvedValue({ hospital: { id: "h1" }, hospitals: [me.hospitals[0]] });
    render(<HospitalSwitcher label="Switch hospital" />);

    fireEvent.click(screen.getByRole("button", { name: /Switch hospital/ }));

    expect(await screen.findByText("You are a hospital admin at this hospital only.")).toBeTruthy();
    expect(mocks.apiPost).not.toHaveBeenCalled();
  });
});
