import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api-client";
import type {
  HospitalAdminLoginResponse,
} from "@/features/auth/api/hospital-admin-login";
import AdminLoginPage from "./AdminLoginPage";

const mocks = vi.hoisted(() => ({
  hospitalAdminLogin: vi.fn(),
  selectHospital: vi.fn(),
  push: vi.fn(),
}));

vi.mock("@/features/auth/api/hospital-admin-login", () => ({
  hospitalAdminLogin: mocks.hospitalAdminLogin,
  selectHospital: mocks.selectHospital,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));

function fillCredentials(identifier = "admin@example.org", password = "secret") {
  fireEvent.change(screen.getByLabelText("Email, or national ID / passport no."), {
    target: { value: identifier },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: password },
  });
}

function submitLogin() {
  const button = screen.getByRole("button", { name: "Log in" });
  const form = button.closest("form");
  if (!form) throw new Error("Login form was not rendered.");
  fireEvent.submit(form);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.hospitalAdminLogin.mockResolvedValue({
    requiresHospitalChoice: false,
    hospital: { id: "hospital-1", name: "Central Hospital" },
    role: "hospital_admin",
  });
  mocks.selectHospital.mockResolvedValue({
    requiresHospitalChoice: false,
    hospital: { id: "hospital-2", name: "Riverside Hospital" },
    role: "hospital_admin",
  });
});

afterEach(() => {
  cleanup();
});

describe("Hospital Admin login page", () => {
  it("requires an identifier and password before submitting", () => {
    render(<AdminLoginPage />);
    const identifier = screen.getByLabelText(
      "Email, or national ID / passport no.",
    ) as HTMLInputElement;
    const password = screen.getByLabelText("Password") as HTMLInputElement;

    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(identifier.required).toBe(true);
    expect(password.required).toBe(true);
    expect(identifier.checkValidity()).toBe(false);
    expect(password.checkValidity()).toBe(false);
    expect(mocks.hospitalAdminLogin).not.toHaveBeenCalled();
  });

  it("shows the generic error for a wrong password", async () => {
    mocks.hospitalAdminLogin.mockRejectedValue(
      new ApiClientError(
        "The details you entered are incorrect",
        "unauthorized",
        401,
      ),
    );
    render(<AdminLoginPage />);
    fillCredentials();
    submitLogin();

    expect((await screen.findByRole("alert")).textContent).toContain(
      "The details you entered are incorrect",
    );
  });

  it("goes straight to the admin page when login completes with one hospital", async () => {
    render(<AdminLoginPage />);
    fillCredentials();
    submitLogin();

    await waitFor(() => {
      expect(mocks.hospitalAdminLogin).toHaveBeenCalledWith(
        "admin@example.org",
        "secret",
        false,
      );
      expect(mocks.push).toHaveBeenCalledWith("/hospital-admin/users");
    });
    expect(screen.queryByText("Choose a hospital")).toBeNull();
  });

  it("shows only the returned choices with address and roles", async () => {
    mocks.hospitalAdminLogin.mockResolvedValue({
      requiresHospitalChoice: true,
      loginTicket: "temporary-ticket",
      hospitals: [
        {
          id: "hospital-1",
          name: "Central Hospital",
          address: "1 Main Street",
          roles: ["hospital_admin"],
        },
        {
          id: "hospital-2",
          name: "Riverside Hospital",
          address: "2 River Road",
          roles: ["hospital_admin"],
        },
      ],
    });
    render(<AdminLoginPage />);
    fillCredentials();
    submitLogin();

    expect(await screen.findByText("Choose a hospital")).toBeTruthy();
    expect(screen.getByText("1 Main Street")).toBeTruthy();
    expect(screen.getByText("2 River Road")).toBeTruthy();
    expect(screen.getAllByText("Hospital Admin")).toHaveLength(2);
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("selects the chosen hospital and completes login", async () => {
    mocks.hospitalAdminLogin.mockResolvedValue({
      requiresHospitalChoice: true,
      loginTicket: "temporary-ticket",
      hospitals: [
        {
          id: "hospital-1",
          name: "Central Hospital",
          address: "1 Main Street",
          roles: ["hospital_admin"],
        },
        {
          id: "hospital-2",
          name: "Riverside Hospital",
          address: "2 River Road",
          roles: ["hospital_admin"],
        },
      ],
    });
    render(<AdminLoginPage />);
    fillCredentials();
    submitLogin();

    fireEvent.click(
      await screen.findByRole("button", { name: "Choose Riverside Hospital" }),
    );

    await waitFor(() => {
      expect(mocks.selectHospital).toHaveBeenCalledWith(
        "temporary-ticket",
        "hospital-2",
      );
      expect(mocks.push).toHaveBeenCalledWith("/hospital-admin/users");
    });
  });

  it("disables the login button while the request is pending", async () => {
    let resolveLogin: (result: HospitalAdminLoginResponse) => void = () => {};
    mocks.hospitalAdminLogin.mockReturnValue(
      new Promise<HospitalAdminLoginResponse>((resolve) => {
        resolveLogin = resolve;
      }),
    );
    render(<AdminLoginPage />);
    fillCredentials();
    submitLogin();

    const button = screen.getByRole("button", { name: "Logging in…" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    resolveLogin({
      requiresHospitalChoice: false,
      hospital: { id: "hospital-1", name: "Central Hospital" },
      role: "hospital_admin",
    });
    await waitFor(() => expect(mocks.push).toHaveBeenCalled());
  });

  it("can show and hide the password", () => {
    render(<AdminLoginPage />);
    const password = screen.getByLabelText("Password") as HTMLInputElement;

    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(password.type).toBe("text");
    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(password.type).toBe("password");
  });
});
