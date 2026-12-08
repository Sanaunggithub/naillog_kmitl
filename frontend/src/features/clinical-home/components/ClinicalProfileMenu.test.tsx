import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ClinicalProfileMenu from "./ClinicalProfileMenu";

const mocks = vi.hoisted(() => ({
  apiPost: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("@/lib/api-client", () => ({
  apiPost: mocks.apiPost,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: mocks.refresh,
    replace: mocks.replace,
  }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ClinicalProfileMenu", () => {
  it("shows sign out on hover and toggles the menu by click", () => {
    render(<ClinicalProfileMenu />);

    const profileButton = screen.getByRole("button", {
      name: "Signed in as Dr. Peerada Sermswan",
    });

    fireEvent.mouseEnter(profileButton.parentElement!);
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeTruthy();

    fireEvent.mouseLeave(profileButton.parentElement!);
    expect(screen.queryByRole("menuitem", { name: "Sign out" })).toBeNull();

    fireEvent.click(profileButton);
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeTruthy();
  });

  it("revokes the session and navigates to login when signing out", async () => {
    mocks.apiPost.mockResolvedValue({ success: true });
    render(<ClinicalProfileMenu />);

    fireEvent.click(
      screen.getByRole("button", {
        name: "Signed in as Dr. Peerada Sermswan",
      }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));

    await waitFor(() => {
      expect(mocks.apiPost).toHaveBeenCalledWith("/auth/logout", {});
      expect(mocks.replace).toHaveBeenCalledWith("/login");
      expect(mocks.refresh).toHaveBeenCalled();
    });
  });

  it("keeps the menu open and reports a logout error", async () => {
    mocks.apiPost.mockRejectedValue(new Error("Please try again."));
    render(<ClinicalProfileMenu />);

    fireEvent.click(
      screen.getByRole("button", {
        name: "Signed in as Dr. Peerada Sermswan",
      }),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Please try again.",
    );
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});
