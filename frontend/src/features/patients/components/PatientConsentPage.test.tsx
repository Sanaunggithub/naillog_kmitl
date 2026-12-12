import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PatientConsentPage from "./PatientConsentPage";
import { PatientCreationProvider } from "./PatientCreationProvider";

const mocks = vi.hoisted(() => ({ replace: vi.fn(), createPatient: vi.fn() }));
const router = { replace: mocks.replace };
const identity = { snapshot: { status: "ready" }, retry: vi.fn() };

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/features/clinical-home/hooks/useClinicalIdentity", () => ({
  default: () => identity,
}));
vi.mock("@/features/consent/api/consent", () => ({
  getCurrentConsentStatement: () =>
    Promise.resolve({ version: "1", translations: { en: "I agree to nail photos." } }),
}));
vi.mock("@/features/patients/api/patients", () => ({
  createPatient: mocks.createPatient,
  uploadPatientPhoto: vi.fn(),
}));

function renderPage() {
  return render(
    <PatientCreationProvider>
      <PatientConsentPage />
    </PatientCreationProvider>,
  );
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

describe("PatientConsentPage", () => {
  it("does not offer to save when step 1's details are missing (reload or direct visit)", async () => {
    renderPage();

    expect((await screen.findByRole("alert")).textContent).toContain("details are missing");
    expect(screen.getByRole("link", { name: "Go back to step 1" }).getAttribute("href")).toBe(
      "/doctor/patients/new",
    );
    expect(screen.getByRole("button", { name: /Sign above to accept/ })).toHaveProperty("disabled", true);
    expect(mocks.createPatient).not.toHaveBeenCalled();
  });

  it("shows the patient restored from this tab after a reload", async () => {
    sessionStorage.setItem(
      "naillog.newPatientDraft",
      JSON.stringify({ hospitalNumber: "HN-000123", firstName: "Somchai", lastName: "Jaidee", nationality: "Thai" }),
    );
    renderPage();

    expect(await screen.findByText("I agree to nail photos.")).toBeTruthy();
    expect(screen.getAllByText("Somchai Jaidee").length).toBeGreaterThan(0);
    expect(screen.queryByText(/details are missing/)).toBeNull();
  });

  it("accepts a patient without a typed HN; the server assigns it", async () => {
    sessionStorage.setItem(
      "naillog.newPatientDraft",
      JSON.stringify({ hospitalNumber: "", firstName: "Somchai", lastName: "Jaidee" }),
    );
    renderPage();

    expect(await screen.findByText(/HN assigned on save/)).toBeTruthy();
    expect(screen.queryByText(/details are missing/)).toBeNull();
  });
});
