"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { HospitalAdminShell } from "@/components/layouts/hospital-admin-shell";
import { Badge, EmptyState, LoadMore, Notice, PageHeader, TableSkeleton, ui, type BadgeTone } from "@/components/admin-ui";
import InviteUserModal from "@/features/staff/components/InviteUserModal";
import {
  listInvitations,
  resendInvitation,
  revokeInvitation,
  sendInvitation,
  type Invitation,
  type InvitationInput,
} from "@/features/invitations/api/invitations";
import { ApiClientError } from "@/lib/api-client";

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Bangkok",
});

const ROLE_LABELS: Record<string, string> = {
  hospital_admin: "Hospital admin", hospital_staff: "Hospital staff", doctor: "Doctor",
};
const STATUS_TONES: Record<string, BadgeTone> = {
  pending: "amber", accepted: "green", expired: "neutral", revoked: "red",
};

export default function InvitationsPage({
  hospitalName,
  initiallyOpen = false,
}: {
  hospitalName: string;
  initiallyOpen?: boolean;
}) {
  const router = useRouter();
  const [items, setItems] = useState<Invitation[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(initiallyOpen);

  const errorMessage = useCallback((error: unknown): string => {
    if (error instanceof ApiClientError) {
      if (error.status === 401 || error.status === 403) {
        setItems([]);
        setCursor(null);
      }
      if (error.status === 401) {
        router.replace("/hospital-admin");
        return "Your session has expired. Redirecting to login.";
      }
      if (error.status === 403) return "You do not have permission to manage invitations.";
      if (error.code === "ALREADY_HAS_ROLES") return "This person already has these roles here";
      if (error.code === "ALREADY_MEMBER") return "This person already belongs to this hospital. Change their roles on the Users page.";
      return error.message;
    }
    return "An unexpected error occurred. Please try again.";
  }, [router]);

  const load = useCallback(async (next?: string) => {
    setLoading(true);
    setListError(null);
    try {
      const result = await listInvitations(next);
      setItems((previous) => next ? [...previous, ...result.items] : result.items);
      setCursor(result.nextCursor);
    } catch (error) {
      setListError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [errorMessage]);

  useEffect(() => {
    void load();
  }, [load]);

  async function send(input: InvitationInput) {
    setBusy(true);
    setActionError(null);
    setSuccess(null);
    try {
      await sendInvitation(input);
      setModalOpen(false);
      setSuccess("Invitation sent successfully.");
      await load();
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function act(invitation: Invitation, action: "resend" | "revoke") {
    if (action === "revoke" && !window.confirm(`Revoke the invitation for ${invitation.email}?`)) return;
    setBusy(true);
    setActionError(null);
    setSuccess(null);
    try {
      if (action === "resend") await resendInvitation(invitation.id);
      else await revokeInvitation(invitation.id);
      setSuccess(action === "resend" ? "Invitation resent successfully." : "Invitation revoked successfully.");
      await load();
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <HospitalAdminShell>
        <PageHeader
          title="Invitations"
          subtitle={`${hospitalName} · Manage invitations to this hospital`}
          actions={<button className={ui.primaryButton} disabled={busy || loading} onClick={() => { setActionError(null); setModalOpen(true); }} type="button">Invite user</button>}
        />
        {success && <Notice role="status" tone="success">{success}</Notice>}
        {!modalOpen && actionError && <Notice role="alert" tone="error">{actionError}</Notice>}
        {listError && <Notice action={<button className={ui.linkButton} disabled={loading || busy} onClick={() => void load()} type="button">Retry</button>} role="alert" tone="error">{listError}</Notice>}
        {loading && items.length === 0 && <TableSkeleton label="Loading invitations..." />}
        {!loading && !listError && items.length === 0 && <div className="mt-[14px]"><EmptyState>No invitations yet.</EmptyState></div>}
        {items.length > 0 && (
          <div className={`${ui.tableWrap} mt-[16px]`}>
            <table className={`${ui.table} min-w-[900px]`}>
              <thead>
                <tr className={ui.headRow}>{["Email", "Roles", "Status", "Sender", "Sent date", "Expiry", "Actions"].map((heading) => <th className={`${ui.th} ${heading === "Actions" ? "text-right" : ""}`} key={heading} scope="col">{heading}</th>)}</tr>
              </thead>
              <tbody>
                {items.map((invitation) => (
                  <tr className={ui.row} key={invitation.id}>
                    <td className={`${ui.td} font-semibold`}>{invitation.email}</td>
                    <td className={ui.td}><div className="flex flex-wrap gap-[4px]">{invitation.roles.map((role) => <Badge key={role} tone={role === "hospital_admin" ? "orange" : role === "doctor" ? "blue" : "neutral"}>{ROLE_LABELS[role] ?? role}</Badge>)}</div></td>
                    <td className={ui.td}><Badge tone={STATUS_TONES[invitation.status] ?? "neutral"}>{invitation.status}</Badge></td>
                    <td className={ui.td}>{invitation.sender.name}</td>
                    <td className={`${ui.tdMuted} whitespace-nowrap`}>{dateFormatter.format(new Date(invitation.createdAt))}</td>
                    <td className={`${ui.tdMuted} whitespace-nowrap`}>{dateFormatter.format(new Date(invitation.expiresAt))}</td>
                    <td className={`${ui.td} whitespace-nowrap text-right`}>
                      {invitation.status === "pending" ? <div className="flex justify-end gap-[5px]">
                        <button className={ui.rowButton} disabled={busy || loading} onClick={() => void act(invitation, "resend")} type="button">Resend</button>
                        <button className={ui.rowDangerButton} disabled={busy || loading} onClick={() => void act(invitation, "revoke")} type="button">Revoke</button>
                      </div> : <span className="text-[10px] text-[#827a74]">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {cursor && <LoadMore disabled={loading || busy} onClick={() => void load(cursor)} />}
        <p className={ui.footnote}>Invitation links are single-use and expire after 7 days.</p>
      </HospitalAdminShell>
      {modalOpen && <InviteUserModal open hospitalName={hospitalName} onClose={() => { setModalOpen(false); setActionError(null); }} onSubmit={(input) => void send(input)} submitting={busy} error={actionError} />}
    </>
  );
}
