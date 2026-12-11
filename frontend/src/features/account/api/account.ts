import { apiGet, apiPatch, apiPost } from "@/lib/api-client";
import type { AuthRole } from "@/features/auth/api/get-me";

export type AccountGender = "male" | "female" | "other";
export type IdentityDocumentType = "thai_national_id" | "passport";

export interface MyAccountHospital {
  hospitalId: string;
  hospitalName: string;
  email?: string;
  roles?: AuthRole[];
}

export interface MyAccountResponse {
  firstName: string;
  lastName: string;
  title: string | null;
  gender: AccountGender | null;
  phoneNumber: string | null;
  identityDocumentType: IdentityDocumentType | null;
  identityDocumentNumber: string | null;
  medicalLicenseNumber: string | null;
  hospitals: MyAccountHospital[];
  currentHospital: MyAccountHospital | null;
  currentRole: AuthRole;
}

export interface UpdateMyAccountInput {
  firstName?: string;
  lastName?: string;
  title?: string | null;
  gender?: AccountGender | null;
  phoneNumber?: string | null;
  identityDocumentType?: IdentityDocumentType | null;
  identityDocumentNumber?: string | null;
  medicalLicenseNumber?: string | null;
}

export interface EmailChangeRequestResponse {
  id: string;
  status: "pending";
  expiresAt: string;
}

export interface ConfirmEmailChangeResponse {
  status: "confirmed";
}

export function getMyAccount(): Promise<MyAccountResponse> {
  return apiGet<MyAccountResponse>("/me/account");
}

export function updateMyAccount(
  input: UpdateMyAccountInput,
): Promise<MyAccountResponse> {
  return apiPatch<MyAccountResponse>("/me/account", input);
}

export function requestHospitalEmailChange(
  hospitalId: string,
  newEmail: string,
): Promise<EmailChangeRequestResponse> {
  return apiPost<EmailChangeRequestResponse>(
    `/me/hospitals/${encodeURIComponent(hospitalId)}/email-change`,
    { newEmail },
  );
}

export function confirmEmailChange(
  token: string,
): Promise<ConfirmEmailChangeResponse> {
  return apiPost<ConfirmEmailChangeResponse>("/me/email-change/confirm", {
    token,
  });
}
