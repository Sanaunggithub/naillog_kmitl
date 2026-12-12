import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ResetPasswordPage from "./ResetPasswordPage";

const originalFetch = globalThis.fetch;

beforeEach(() => {
  window.history.replaceState(null, "", "/reset-password?token=secret-token");
  globalThis.fetch = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ success: true }), { status: 200 }),
  );
});

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
  localStorage.clear();
});

function fill(password: string, confirmation = password) {
  fireEvent.change(screen.getByLabelText("New password"), { target: { value: password } });
  fireEvent.change(screen.getByLabelText("Confirm new password"), {
    target: { value: confirmation },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save new password" }));
}

describe("ResetPasswordPage (FR-AUTH-09)", () => {
  it("removes the token from the address bar", () => {
    render(<ResetPasswordPage token="secret-token" />);
    expect(window.location.search).toBe("");
  });

  it("submits the token and new password, then links to the remembered login page", async () => {
    localStorage.setItem("naillog.passwordResetOrigin", "system-admin");
    render(<ResetPasswordPage token="secret-token" />);

    fill("newpass123");

    expect((await screen.findByRole("status")).textContent).toContain("Your password has been changed");
    expect((screen.getByRole("link", { name: "Go to log in" })).getAttribute("href")).toBe("/system-admin",
    );
    const [url, init] = vi.mocked(globalThis.fetch).mock.calls[0];
    expect(String(url)).toMatch(/\/api\/v1\/auth\/reset-password$/);
    expect(JSON.parse(String(init?.body))).toEqual({
      token: "secret-token",
      newPassword: "newpass123",
    });
  });

  it("checks the password rule and confirmation before calling the API", () => {
    render(<ResetPasswordPage token="secret-token" />);

    fill("short1");
    expect((screen.getByRole("alert")).textContent).toContain("at least 8 characters");

    fill("newpass123", "newpass124");
    expect((screen.getByRole("alert")).textContent).toContain("The passwords do not match");
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("offers a new link when the token is invalid or expired", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      new Response(
        JSON.stringify({ message: "The password reset link is invalid or expired" }),
        { status: 400 },
      ),
    );
    render(<ResetPasswordPage token="secret-token" />);

    fill("newpass123");

    expect((await screen.findByRole("link", { name: "Request a new link" })).getAttribute("href")).toBe("/forgot-password?from=login",
    );
  });

  it("shows the invalid-link state when the link has no token", () => {
    render(<ResetPasswordPage token="" />);
    expect((screen.getByRole("alert")).textContent).toContain("invalid or expired");
  });
});
