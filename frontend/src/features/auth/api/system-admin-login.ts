import { apiPost, ApiClientError } from "@/lib/api-client";

export interface SystemAdminLoginResponse {
  requiresHospitalChoice: false;
}

export async function systemAdminLogin(
  email: string,
  password: string,
): Promise<SystemAdminLoginResponse> {
  const response = await apiPost<SystemAdminLoginResponse>(
    "/auth/system-admin/login",
    { identifier: email, password },
  );

  if (response.requiresHospitalChoice !== false) {
    throw new ApiClientError(
      "The server returned an unexpected login response.",
      "server",
      200,
    );
  }

  return response;
}
