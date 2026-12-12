import { StrictMode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ClinicalSettingsPage from "./ClinicalSettingsPage";

const mocks = vi.hoisted(() => ({
  getMyAccount: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("@/features/account/api/account", () => ({
  getMyAccount: mocks.getMyAccount,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock("@/features/clinical-home/hooks/useClinicalIdentity", () => ({
  default: () => ({
    snapshot: { status: "ready", identity: {} },
    retry: vi.fn(),
  }),
  getClinicalDisplayName: (user: { firstName: string; lastName: string }) =>
    `${user.firstName} ${user.lastName}`,
  getClinicalInitials: (user: { firstName: string; lastName: string }) =>
    `${user.firstName[0]}${user.lastName[0]}`,
  getClinicalRoleLabel: () => "Doctor",
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ClinicalSettingsPage", () => {
  it("loads the account in Strict Mode when identity is already ready", async () => {
    mocks.getMyAccount.mockResolvedValue({
      firstName: "Jane",
      lastName: "Doe",
      title: null,
      gender: null,
      phoneNumber: null,
      identityDocumentType: null,
      identityDocumentNumber: null,
      medicalLicenseNumber: null,
      hospitals: [],
      currentHospital: null,
      currentRole: "doctor",
    });

    render(
      <StrictMode>
        <ClinicalSettingsPage />
      </StrictMode>,
    );

    expect(await screen.findByText("Jane Doe")).toBeTruthy();
    expect(mocks.getMyAccount).toHaveBeenCalled();
  });
});
