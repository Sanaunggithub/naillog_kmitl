import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ClinicalLoginPage from "./ClinicalLoginPage";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));

const originalFetch = globalThis.fetch;

beforeEach(() => {
  vi.clearAllMocks();
  globalThis.fetch = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ success: true }), { status: 200 }),
  );
});

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
});

describe("Clinical login page", () => {
  it("redirects to the clinical home after successful login", async () => {
    render(<ClinicalLoginPage />);

    fireEvent.change(
      screen.getByLabelText(
        "Email, national ID / passport, or license no.",
      ),
      { target: { value: "doctor@example.org" } },
    );
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "password123" },
    });

    const form = screen.getByRole("button", { name: "Log in" }).closest("form");
    if (!form) throw new Error("Login form was not rendered.");
    fireEvent.submit(form);

    await waitFor(() => {
      expect(mocks.push).toHaveBeenCalledWith("/doctor/home");
    });
  });
});
