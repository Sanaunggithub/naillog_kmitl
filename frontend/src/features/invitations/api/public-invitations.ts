import { apiGet, apiPost } from "@/lib/api-client";

export type PublicInvitationRole = "system_admin" | "hospital_admin" | "hospital_staff" | "doctor";

export interface InvitationPreview {
  sender: string;
  hospital: string | null;
  roles: PublicInvitationRole[];
  expiresAt: string;
  suggestedFlow: "new" | "existing";
}

export interface AcceptNewInvitation {
  token: string;
  personalInfo: {
    firstName: string;
    lastName: string;
    title?: string;
    gender?: "male" | "female" | "other";
    phoneNumber?: string;
    identityDocumentType?: "thai_national_id" | "passport";
    identityDocumentNumber?: string;
    medicalLicenseNumber?: string;
  };
  email?: string;
  password: string;
  acceptTerms: boolean;
  termsVersion: string;
}

export interface AcceptExistingInvitation {
  token: string;
  identifier: string;
  password: string;
  emailForHospital: string;
}

export interface InvitationAccepted {
  accepted: true;
  loginInterface: "app" | "hospital_admin_web" | "system_admin_web";
}

export function previewInvitation(token: string): Promise<InvitationPreview> {
  return apiGet(`/invitations/preview?${new URLSearchParams({ token })}`);
}

export function acceptNewInvitation(input: AcceptNewInvitation): Promise<InvitationAccepted> {
  return apiPost("/invitations/accept-new", input);
}

export function acceptExistingInvitation(input: AcceptExistingInvitation): Promise<InvitationAccepted> {
  return apiPost("/invitations/accept-existing", input);
}
