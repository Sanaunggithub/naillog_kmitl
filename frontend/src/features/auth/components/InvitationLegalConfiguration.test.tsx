import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  delete process.env.NEXT_PUBLIC_TERMS_VERSION;
  delete process.env.NEXT_PUBLIC_TERMS_URL;
  delete process.env.NEXT_PUBLIC_PRIVACY_URL;
});
vi.mock("@/features/invitations/api/public-invitations", () => ({
  previewInvitation: vi.fn().mockResolvedValue({
    sender: "Admin", hospital: "Hospital", roles: ["doctor"],
    expiresAt: "2026-12-11T12:00:00Z", suggestedFlow: "new",
  }),
  acceptNewInvitation: vi.fn(), acceptExistingInvitation: vi.fn(),
}));
import InvitationAccountPage from "./InvitationAccountPage";

afterEach(cleanup);

describe("invitation legal configuration", () => {
  it("blocks account creation if approved legal configuration is missing", async () => {
    window.history.replaceState({}, "", "/accept-invitation?token=secret");
    render(<InvitationAccountPage />);
    expect(await screen.findByText(/terms and privacy policy are not configured/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Create account and join" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "I already have a Naillog account" })).toBeTruthy();
  });
});
