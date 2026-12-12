import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HospitalSelectionPage from "./HospitalSelectionPage";

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  assign: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
}));

// Next keeps the router object stable between renders; mirror that here.
const router = { push: mocks.push, replace: mocks.replace };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
}));

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client");
  return { ...actual, apiGet: mocks.apiGet, apiPost: mocks.apiPost };
});

const me = {
  user: { id: "u1", firstName: "Peerada", lastName: "Suk", title: "Dr." },
  interface: "app",
  hospital: { id: "h1", name: "Riverside Hospital" },
  role: "doctor",
  hospitals: [
    { id: "h1", name: "Riverside Hospital", roles: ["doctor"] },
    { id: "h2", name: "Lakeside Hospital", roles: ["hospital_staff", "hospital_admin"] },
    { id: "h3", name: "Admin Only Hospital", roles: ["hospital_admin"] },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("location", { ...window.location, assign: mocks.assign });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("HospitalSelectionPage", () => {
  it("lists the user's clinical hospitals with the current one selected", async () => {
    mocks.apiGet.mockResolvedValue(me);
    render(<HospitalSelectionPage />);

    expect(await screen.findByText("Lakeside Hospital")).toBeTruthy();
    expect(screen.getByText(/Hi Dr\. Peerada Suk\./)).toBeTruthy();
    expect(screen.queryByText("Admin Only Hospital")).toBeNull();
    expect(screen.getByRole("radio", { name: /Riverside Hospital/ })).toHaveProperty("checked", true);
    expect(screen.getByText("Current")).toBeTruthy();
  });

  it("switches the session to the chosen hospital and reloads home", async () => {
    mocks.apiGet.mockResolvedValue(me);
    mocks.apiPost.mockResolvedValue({ ...me, hospital: { id: "h2", name: "Lakeside Hospital" } });
    render(<HospitalSelectionPage />);

    fireEvent.click(await screen.findByRole("radio", { name: /Lakeside Hospital/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue to Lakeside Hospital" }));

    await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith("/doctor/home"));
    expect(mocks.apiPost).toHaveBeenCalledWith("/auth/switch-context", { hospitalId: "h2" });
  });

  it("goes home without switching when the current hospital is kept", async () => {
    mocks.apiGet.mockResolvedValue(me);
    render(<HospitalSelectionPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Continue to Riverside Hospital" }));

    expect(mocks.push).toHaveBeenCalledWith("/doctor/home");
    expect(mocks.apiPost).not.toHaveBeenCalled();
  });

  it("shows the switch error and lets the user try again", async () => {
    mocks.apiGet.mockResolvedValue(me);
    mocks.apiPost.mockRejectedValue(new Error("You can't switch to that hospital."));
    render(<HospitalSelectionPage />);

    fireEvent.click(await screen.findByRole("radio", { name: /Lakeside Hospital/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue to Lakeside Hospital" }));

    expect((await screen.findByRole("alert")).textContent).toContain("You can't switch to that hospital.");
    expect(mocks.assign).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Continue to Lakeside Hospital" })).toHaveProperty("disabled", false);
  });

  it("shows a retry when hospitals fail to load", async () => {
    mocks.apiGet.mockRejectedValueOnce(new Error("Server unavailable")).mockResolvedValueOnce(me);
    render(<HospitalSelectionPage />);

    expect((await screen.findByRole("alert")).textContent).toContain("Server unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Lakeside Hospital")).toBeTruthy();
  });

  it("finishes a multi-hospital login with the stored ticket (FR-AUTH-05)", async () => {
    sessionStorage.setItem(
      "naillog.clinicalLoginChoice",
      JSON.stringify({
        loginTicket: "ticket-1",
        hospitals: me.hospitals,
        expiresAt: Date.now() + 60_000,
      }),
    );
    mocks.apiPost.mockResolvedValue({ requiresHospitalChoice: false });
    render(<HospitalSelectionPage />);

    expect(await screen.findByText(/You work at more than one hospital\./)).toBeTruthy();
    expect(mocks.apiGet).not.toHaveBeenCalled();
    expect(screen.queryByText("Admin Only Hospital")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /Lakeside Hospital/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue to Lakeside Hospital" }));

    await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith("/doctor/home"));
    expect(mocks.apiPost).toHaveBeenCalledWith("/auth/select-hospital", {
      loginTicket: "ticket-1",
      hospitalId: "h2",
    });
    expect(sessionStorage.getItem("naillog.clinicalLoginChoice")).toBeNull();
  });

  it("ignores an expired login ticket and loads the session instead", async () => {
    sessionStorage.setItem(
      "naillog.clinicalLoginChoice",
      JSON.stringify({ loginTicket: "old", hospitals: me.hospitals, expiresAt: Date.now() - 1 }),
    );
    mocks.apiGet.mockResolvedValue(me);
    render(<HospitalSelectionPage />);

    expect(await screen.findByText("Current")).toBeTruthy();
    expect(mocks.apiGet).toHaveBeenCalled();
    expect(sessionStorage.getItem("naillog.clinicalLoginChoice")).toBeNull();
  });
});
