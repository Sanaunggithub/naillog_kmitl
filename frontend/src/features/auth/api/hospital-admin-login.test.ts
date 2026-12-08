import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api-client";
import {
  hospitalAdminLogin,
  selectHospital,
} from "./hospital-admin-login";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stubFetch(body: unknown, status = 200) {
  const fetchMock = vi.fn().mockResolvedValue(jsonResponse(body, status));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("hospitalAdminLogin", () => {
  it("supports immediate login when there is one eligible hospital", async () => {
    const fetchMock = stubFetch({
      requiresHospitalChoice: false,
      hospital: { id: "hospital-1", name: "Central Hospital" },
      role: "hospital_admin",
    });

    await expect(
      hospitalAdminLogin("admin@example.org", "secret", true),
    ).resolves.toEqual({
      requiresHospitalChoice: false,
      hospital: { id: "hospital-1", name: "Central Hospital" },
      role: "hospital_admin",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/v1\/auth\/hospital-admin\/login$/),
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        body: JSON.stringify({
          identifier: "admin@example.org",
          password: "secret",
          keepLoggedIn: true,
        }),
      }),
    );
  });

  it("returns the ticket and hospital options when multiple hospitals apply", async () => {
    stubFetch({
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

    await expect(
      hospitalAdminLogin("admin@example.org", "secret", false),
    ).resolves.toMatchObject({
      requiresHospitalChoice: true,
      loginTicket: "temporary-ticket",
      hospitals: [{ id: "hospital-1" }, { id: "hospital-2" }],
    });
  });

  it.each([
    ["wrong credentials", "The details you entered are incorrect"],
    ["locked login", "The details you entered are incorrect"],
    ["non-admin account", "The details you entered are incorrect"],
    [
      "disabled account",
      "You cannot log in. Please contact your administrator.",
    ],
  ])("returns the backend 401 message for %s", async (_case, message) => {
    stubFetch({ statusCode: 401, message, error: "Unauthorized" }, 401);

    await expect(
      hospitalAdminLogin("admin@example.org", "secret", false),
    ).rejects.toMatchObject({
      name: "ApiClientError",
      kind: "unauthorized",
      status: 401,
      message,
    });
  });

  it("returns backend validation errors", async () => {
    stubFetch(
      {
        statusCode: 400,
        message: ["password must be a string"],
        error: "Bad Request",
      },
      400,
    );

    await expect(hospitalAdminLogin("", "", false)).rejects.toMatchObject({
      kind: "validation",
      status: 400,
      message: "password must be a string",
    });
  });

  it("returns a shared network error shape", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    await expect(
      hospitalAdminLogin("admin@example.org", "secret", false),
    ).rejects.toBeInstanceOf(ApiClientError);
    await expect(
      hospitalAdminLogin("admin@example.org", "secret", false),
    ).rejects.toMatchObject({ kind: "network" });
  });
});

describe("selectHospital", () => {
  it("sends the ticket and selected hospital, then returns the completed login", async () => {
    const fetchMock = stubFetch({
      requiresHospitalChoice: false,
      hospital: { id: "hospital-2", name: "Riverside Hospital" },
      role: "hospital_admin",
    });

    await expect(
      selectHospital("temporary-ticket", "hospital-2"),
    ).resolves.toEqual({
      requiresHospitalChoice: false,
      hospital: { id: "hospital-2", name: "Riverside Hospital" },
      role: "hospital_admin",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/v1\/auth\/select-hospital$/),
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        body: JSON.stringify({
          loginTicket: "temporary-ticket",
          hospitalId: "hospital-2",
        }),
      }),
    );
  });
});
