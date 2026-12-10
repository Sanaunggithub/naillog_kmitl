import { apiGet, apiPost } from "@/lib/api-client";

export type InvitationRole = "hospital_admin" | "hospital_staff" | "doctor";
export type InvitationStatus = "pending" | "accepted" | "expired" | "revoked";

export interface Invitation {
  id: string;
  email: string;
  roles: InvitationRole[];
  status: InvitationStatus;
  sender: { id: string; name: string };
  createdAt: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  hospitalId: string | null;
  hospitalName: string | null;
}

export interface InvitationList {
  items: Invitation[];
  nextCursor: string | null;
}

export interface InvitationInput {
  email: string;
  roles: InvitationRole[];
  message?: string;
}

export interface CreatedInvitation {
  id: string;
  email: string;
  status: "pending";
  roles: InvitationRole[];
  createdAt: string;
  expiresAt: string;
}

const BASE = "/hospital-admin/invitations";

export function listInvitations(cursor?: string): Promise<InvitationList> {
  return apiGet<InvitationList>(
    cursor ? `${BASE}?${new URLSearchParams({ cursor })}` : BASE,
  );
}

export function sendInvitation(input: InvitationInput): Promise<CreatedInvitation> {
  return apiPost<CreatedInvitation>(BASE, input);
}

export function resendInvitation(id: string): Promise<{ id: string; status: "pending"; expiresAt: string }> {
  return apiPost(`${BASE}/${encodeURIComponent(id)}/resend`, {});
}

export function revokeInvitation(id: string): Promise<{ id: string; status: "revoked"; revokedAt: string }> {
  return apiPost(`${BASE}/${encodeURIComponent(id)}/revoke`, {});
}
