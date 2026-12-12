import { apiPost } from "@/lib/api-client";

export interface ForgotPasswordResponse {
  message: string;
}

/**
 * Requests reset instructions (FR-AUTH-09). The backend always answers with the
 * same generic message, whether or not an account matches the identifier.
 */
export async function requestPasswordReset(
  identifier: string,
): Promise<ForgotPasswordResponse> {
  return apiPost<ForgotPasswordResponse>("/auth/forgot-password", {
    identifier,
  });
}

/** Redeems a single-use, 30-minute reset token from the email link. */
export async function resetPassword(
  token: string,
  newPassword: string,
): Promise<{ success: true }> {
  return apiPost<{ success: true }>("/auth/reset-password", {
    token,
    newPassword,
  });
}
