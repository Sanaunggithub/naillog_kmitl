import { apiGet, apiPost } from "@/lib/api-client";
import type { Invitation } from "@/features/invitations/api/invitations";

// System admins invite exactly one admin role (backend CreateSystemInvitationDto).
export type SystemInvitationRole = "system_admin" | "hospital_admin";

export type SystemInvitation = Omit<Invitation, "roles"> & {
  roles: string[];
};

export interface SystemInvitationList {
  items: SystemInvitation[];
  nextCursor: string | null;
}

export type SystemInvitationInput =
  | { email: string; roles: ["system_admin"] }
  | { email: string; roles: ["hospital_admin"]; hospitalId: string };

export interface CreatedSystemInvitation {
  id: string;
  email: string;
  status: "pending";
  roles: SystemInvitationRole[];
  createdAt: string;
  expiresAt: string;
}

const BASE = "/system-admin/invitations";

export function listSystemInvitations(cursor?: string): Promise<SystemInvitationList> {
  return apiGet<SystemInvitationList>(
    cursor ? `${BASE}?${new URLSearchParams({ cursor })}` : BASE,
  );
}

export function sendSystemInvitation(input: SystemInvitationInput): Promise<CreatedSystemInvitation> {
  return apiPost<CreatedSystemInvitation>(BASE, input);
}

export function resendSystemInvitation(id: string): Promise<{ id: string; status: "pending"; expiresAt: string }> {
  return apiPost(`${BASE}/${encodeURIComponent(id)}/resend`, {});
}

export function revokeSystemInvitation(id: string): Promise<{ id: string; status: "revoked"; revokedAt: string }> {
  return apiPost(`${BASE}/${encodeURIComponent(id)}/revoke`, {});
}
