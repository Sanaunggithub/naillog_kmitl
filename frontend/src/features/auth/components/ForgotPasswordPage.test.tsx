import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ForgotPasswordPage from "./ForgotPasswordPage";

const originalFetch = globalThis.fetch;

beforeEach(() => {
  globalThis.fetch = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ message: "generic" }), { status: 200 }),
  );
});

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
  localStorage.clear();
});

describe("ForgotPasswordPage (FR-AUTH-09)", () => {
  it("sends the identifier and shows the same generic confirmation", async () => {
    render(<ForgotPasswordPage origin="system-admin" />);

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: " admin@example.org " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));

    expect((await screen.findByRole("status")).textContent).toContain(
      "If an account matches the details you entered",
    );
    const [url, init] = vi.mocked(globalThis.fetch).mock.calls[0];
    expect(String(url)).toMatch(/\/api\/v1\/auth\/forgot-password$/);
    expect(JSON.parse(String(init?.body))).toEqual({ identifier: "admin@example.org" });
  });

  it("remembers the origin and links back to that login page", () => {
    render(<ForgotPasswordPage origin="hospital-admin" />);

    expect(localStorage.getItem("naillog.passwordResetOrigin")).toBe("hospital-admin");
    expect((screen.getByRole("link", { name: "Back to log in" })).getAttribute("href")).toBe("/hospital-admin",
    );
    expect(screen.getByLabelText("Email or national ID / passport")).toBeTruthy();
  });

  it("shows a server error without the confirmation", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "boom" }), { status: 500 }),
    );
    render(<ForgotPasswordPage origin="login" />);

    fireEvent.change(
      screen.getByLabelText("Email, national ID / passport, or license no."),
      { target: { value: "doctor@example.org" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));

    expect((await screen.findByRole("alert")).textContent).toContain("A server error occurred");
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });
});
