import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api-client";

const mocks = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_TERMS_VERSION = "test-version";
  process.env.NEXT_PUBLIC_TERMS_URL = "/terms";
  process.env.NEXT_PUBLIC_PRIVACY_URL = "/privacy";
  return { preview: vi.fn(), acceptNew: vi.fn(), acceptExisting: vi.fn() };
});
vi.mock("@/features/invitations/api/public-invitations", () => ({
  previewInvitation: mocks.preview, acceptNewInvitation: mocks.acceptNew,
  acceptExistingInvitation: mocks.acceptExisting,
}));
import InvitationAccountPage from "./InvitationAccountPage";

const preview = {
  sender: "Admin A", hospital: "Hospital A", roles: ["doctor"],
  expiresAt: "2026-12-11T12:00:00Z", suggestedFlow: "new",
};

function enterNew() {
  fireEvent.change(screen.getByLabelText("First name"), { target: { value: "Jane" } });
  fireEvent.change(screen.getByLabelText("Last name"), { target: { value: "Doe" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password1" } });
  fireEvent.click(screen.getByRole("checkbox"));
}

function enterExisting() {
  fireEvent.change(screen.getByLabelText(/Email, national ID/), { target: { value: "jane@example.com" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password1" } });
  fireEvent.change(screen.getByLabelText("Email for this hospital"), { target: { value: "jane@example.com" } });
}

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState({}, "", "/accept-invitation?token=secret");
  mocks.preview.mockResolvedValue(preview);
  mocks.acceptNew.mockResolvedValue({ accepted: true, loginInterface: "app" });
  mocks.acceptExisting.mockResolvedValue({ accepted: true, loginInterface: "app" });
});
afterEach(cleanup);

describe("public invitation acceptance", () => {
  it("previews the sender, roles, Bangkok expiry and new-user form without showing the token", async () => {
    render(<InvitationAccountPage />);
    expect(await screen.findByText(/Admin A/)).toBeTruthy();
    expect(screen.getByText("Hospital A")).toBeTruthy();
    expect(screen.getByText("doctor")).toBeTruthy();
    expect(screen.getByText(/Bangkok time/).textContent).toContain("19:00");
    expect(screen.getByRole("heading", { name: "Create your account" })).toBeTruthy();
    expect(document.body.textContent).not.toContain("secret");
    expect(mocks.preview).toHaveBeenCalledWith("secret");
    expect(screen.getByText(/Use 8–72 characters/)).toBeTruthy();
  });

  it.each([
    ["INVITATION_USED", "already been used"],
    ["INVITATION_EXPIRED", "expired"],
    ["INVITATION_REVOKED", "been revoked"],
  ])("shows an unavailable page for %s", async (code, message) => {
    mocks.preview.mockRejectedValue(new ApiClientError("Gone", "http", 410, code));
    render(<InvitationAccountPage />);
    expect((await screen.findByRole("alert")).textContent).toContain(message);
    expect(screen.getByText(/Ask the hospital administrator/)).toBeTruthy();
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("handles unknown and missing tokens", async () => {
    mocks.preview.mockRejectedValue(new ApiClientError("Not found", "http", 404));
    const page = render(<InvitationAccountPage />);
    expect((await screen.findByRole("alert")).textContent).toContain("not been found");
    page.unmount();
    window.history.replaceState({}, "", "/accept-invitation");
    render(<InvitationAccountPage />);
    expect((await screen.findByRole("alert")).textContent).toContain("missing its token");
    expect(mocks.preview).toHaveBeenCalledTimes(1);
  });

  it("retries a network failure", async () => {
    mocks.preview.mockRejectedValueOnce(new ApiClientError("Connection failed", "network")).mockResolvedValueOnce(preview);
    render(<InvitationAccountPage />);
    expect(await screen.findByText("Connection failed")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("heading", { name: "Create your account" })).toBeTruthy();
  });

  it("submits a new doctor account with optional fields and links to login", async () => {
    render(<InvitationAccountPage />);
    await screen.findByText(/Admin A/);
    enterNew();
    fireEvent.change(screen.getByLabelText("Title (optional)"), { target: { value: "Dr." } });
    fireEvent.change(screen.getByLabelText("Medical license number (optional)"), { target: { value: "AB123" } });
    fireEvent.change(screen.getByLabelText("Email for this hospital (optional)"), { target: { value: "new@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account and join" }));
    await waitFor(() => expect(mocks.acceptNew).toHaveBeenCalledWith({
      token: "secret", personalInfo: { firstName: "Jane", lastName: "Doe", title: "Dr.", medicalLicenseNumber: "AB123" },
      email: "new@example.com", password: "password1", acceptTerms: true, termsVersion: "test-version",
    }));
    expect((await screen.findByRole("link", { name: "Clinical login" })).getAttribute("href")).toBe("/login");
  });

  it("shows staff/admin fields, validates ID format, and offers both login pages", async () => {
    mocks.preview.mockResolvedValue({ ...preview, roles: ["hospital_admin", "hospital_staff"] });
    render(<InvitationAccountPage />);
    await screen.findByText(/Admin A/);
    expect(screen.queryByLabelText("Title (optional)")).toBeNull();
    enterNew();
    fireEvent.change(screen.getByLabelText("Identity document (optional)"), { target: { value: "thai_national_id" } });
    fireEvent.change(screen.getByLabelText("Identity document number"), { target: { value: "123" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account and join" }));
    expect(screen.getByRole("alert").textContent).toContain("13 digits");
    expect(mocks.acceptNew).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Identity document number"), { target: { value: "1234567890123" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account and join" }));
    expect(await screen.findByRole("link", { name: "Hospital admin login" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Clinical login" })).toBeTruthy();
    expect(mocks.acceptNew.mock.calls[0][0].personalInfo).toMatchObject({ identityDocumentType: "thai_national_id", identityDocumentNumber: "1234567890123" });
  });

  it("opens existing flow, allows switching and posts existing account credentials", async () => {
    mocks.preview.mockResolvedValue({ ...preview, suggestedFlow: "existing", roles: ["hospital_admin"] });
    render(<InvitationAccountPage />);
    await screen.findByRole("heading", { name: "Log in to accept" });
    fireEvent.click(screen.getByRole("button", { name: "I'm new to Naillog" }));
    expect(screen.getByRole("heading", { name: "Create your account" })).toBeTruthy();
    expect(screen.queryByLabelText("Gender (optional)")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "I already have a Naillog account" }));
    enterExisting();
    fireEvent.click(screen.getByRole("button", { name: "Verify account and join" }));
    await waitFor(() => expect(mocks.acceptExisting).toHaveBeenCalledWith({
      token: "secret", identifier: "jane@example.com", password: "password1", emailForHospital: "jane@example.com",
    }));
    expect((await screen.findByRole("link", { name: "Hospital admin login" })).getAttribute("href")).toBe("/hospital-admin");
    expect(screen.queryByRole("link", { name: "Clinical login" })).toBeNull();
  });

  it("switches flows on WRONG_FLOW and preserves generic duplicate and validation messages", async () => {
    mocks.acceptNew.mockRejectedValueOnce(new ApiClientError("Use the other flow", "http", 409, "WRONG_FLOW"));
    mocks.acceptExisting.mockRejectedValueOnce(new ApiClientError("One or more values are already in use", "http", 409, "DUPLICATE_IDENTIFIER"))
      .mockRejectedValueOnce(new ApiClientError("emailForHospital must be an email", "validation", 422));
    render(<InvitationAccountPage />);
    await screen.findByText(/Admin A/);
    enterNew();
    fireEvent.click(screen.getByRole("button", { name: "Create account and join" }));
    expect(await screen.findByText(/Please use the other account option/)).toBeTruthy();
    enterExisting();
    fireEvent.click(screen.getByRole("button", { name: "Verify account and join" }));
    expect((await screen.findByRole("alert")).textContent).toBe("One or more values are already in use");
    fireEvent.click(screen.getByRole("button", { name: "Verify account and join" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("emailForHospital must be an email"));
  });

  it("prevents duplicate submissions while awaiting the server", async () => {
    let resolve!: (value: { accepted: true; loginInterface: string }) => void;
    mocks.acceptNew.mockReturnValue(new Promise((done) => { resolve = done; }));
    render(<InvitationAccountPage />);
    await screen.findByText(/Admin A/);
    enterNew();
    const button = screen.getByRole("button", { name: "Create account and join" });
    fireEvent.click(button);
    fireEvent.submit(button.closest("form")!);
    expect(mocks.acceptNew).toHaveBeenCalledTimes(1);
    expect((screen.getByRole("button", { name: /Creating account/ }) as HTMLButtonElement).disabled).toBe(true);
    resolve({ accepted: true, loginInterface: "app" });
    expect(await screen.findByText("Invitation accepted")).toBeTruthy();
  });

  it("handles expiration during acceptance and switches existing WRONG_FLOW", async () => {
    mocks.preview.mockResolvedValue({ ...preview, suggestedFlow: "existing" });
    mocks.acceptExisting.mockRejectedValue(new ApiClientError("Wrong flow", "http", 409, "WRONG_FLOW"));
    mocks.acceptNew.mockRejectedValue(new ApiClientError("Expired", "http", 410, "INVITATION_EXPIRED"));
    render(<InvitationAccountPage />);
    await screen.findByRole("heading", { name: "Log in to accept" });
    enterExisting();
    fireEvent.click(screen.getByRole("button", { name: "Verify account and join" }));
    await screen.findByRole("heading", { name: "Create your account" });
    enterNew();
    fireEvent.click(screen.getByRole("button", { name: "Create account and join" }));
    expect((await screen.findByRole("alert")).textContent).toContain("expired");
    expect(screen.queryByRole("heading", { name: "Create your account" })).toBeNull();
  });

  it("keeps the form available after a network error and retries submission", async () => {
    mocks.acceptNew.mockRejectedValueOnce(new ApiClientError("Can't reach the server. Try again.", "network"))
      .mockResolvedValueOnce({ accepted: true, loginInterface: "app" });
    render(<InvitationAccountPage />);
    await screen.findByText(/Admin A/);
    enterNew();
    fireEvent.click(screen.getByRole("button", { name: "Create account and join" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Try again");
    fireEvent.click(screen.getByRole("button", { name: "Create account and join" }));
    expect(await screen.findByText("Invitation accepted")).toBeTruthy();
    expect(mocks.acceptNew).toHaveBeenCalledTimes(2);
  });
});
