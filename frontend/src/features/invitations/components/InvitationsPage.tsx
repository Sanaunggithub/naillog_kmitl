"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AdminSidebar, type AdminNavItem } from "@/components/layouts/admin-sidebar";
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

const NAV_ITEMS: AdminNavItem[] = [
  { label: "Users", href: "/hospital-admin/users", icon: "users" },
  { label: "Invitations", href: "/hospital-admin/invitations", icon: "mail" },
  { label: "Patients", href: "/hospital-admin/patients", icon: "patients" },
  { label: "Hospital settings", href: "/hospital-admin/settings", icon: "settings" },
  { label: "Audit log", href: "/hospital-admin/audit-log", icon: "audit" },
];

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Bangkok",
});

export default function InvitationsPage({
  hospitalName,
  profileName,
  profileInitials,
  initiallyOpen = false,
}: {
  hospitalName: string;
  profileName: string;
  profileInitials: string;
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
    <div className="flex min-h-screen bg-[#faf8f5] max-md:flex-col">
      <AdminSidebar
        activeHref="/hospital-admin/invitations"
        footerLinkHref="/doctor"
        footerLinkLabel="Open Naillog app as Doctor"
        navItems={NAV_ITEMS}
        profileInitials={profileInitials}
        profileName={profileName}
        sectionLabel="Hospital admin"
        workspaceAction="Switch hospital"
        workspaceName={hospitalName}
      />
      <main className="min-w-0 flex-1 px-[26px] pb-10 pt-[23px] max-md:px-4">
        <header className="flex items-start justify-between gap-5">
          <div>
            <h1 className="text-[22px] font-semibold text-[#211b17]">Invitations</h1>
            <p className="mt-1 text-[12px] text-[#716a65]">{hospitalName} · Manage invitations to this hospital</p>
          </div>
          <button className="rounded-[11px] bg-[#c75100] px-4 py-3 text-[11px] font-semibold text-white disabled:opacity-50" disabled={busy || loading} onClick={() => { setActionError(null); setModalOpen(true); }} type="button">Invite user</button>
        </header>
        {success && <p role="status" className="mt-4 text-sm text-green-700">{success}</p>}
        {!modalOpen && actionError && <p role="alert" className="mt-4 text-sm text-red-700">{actionError}</p>}
        {listError && <div role="alert" className="mt-4 text-sm text-red-700">{listError} <button className="underline" disabled={loading || busy} onClick={() => void load()} type="button">Retry</button></div>}
        {loading && <p role="status" className="mt-5 text-sm">Loading invitations...</p>}
        {!loading && !listError && items.length === 0 && <p className="mt-5 text-sm text-[#716a65]">No invitations yet.</p>}
        {items.length > 0 && (
          <div className="mt-5 overflow-x-auto rounded-xl border border-[#e5dfdb] bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#f7f4f1] text-[#625b56]">
                <tr>{["Email", "Roles", "Status", "Sender", "Sent date", "Expiry", "Actions"].map((heading) => <th className="whitespace-nowrap px-4 py-3" key={heading} scope="col">{heading}</th>)}</tr>
              </thead>
              <tbody>
                {items.map((invitation) => (
                  <tr className="border-t border-[#e5dfdb]" key={invitation.id}>
                    <td className="px-4 py-3">{invitation.email}</td>
                    <td className="px-4 py-3">{invitation.roles.join(", ")}</td>
                    <td className="px-4 py-3">{invitation.status}</td>
                    <td className="px-4 py-3">{invitation.sender.name}</td>
                    <td className="whitespace-nowrap px-4 py-3">{dateFormatter.format(new Date(invitation.createdAt))}</td>
                    <td className="whitespace-nowrap px-4 py-3">{dateFormatter.format(new Date(invitation.expiresAt))}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {invitation.status === "pending" && <>
                        <button className="mr-3 text-[#a94300] underline disabled:opacity-50" disabled={busy || loading} onClick={() => void act(invitation, "resend")} type="button">Resend</button>
                        <button className="text-red-700 underline disabled:opacity-50" disabled={busy || loading} onClick={() => void act(invitation, "revoke")} type="button">Revoke</button>
                      </>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {cursor && <button className="mt-4 rounded-lg border border-[#e5dfdb] px-4 py-2 text-sm disabled:opacity-50" disabled={loading || busy} onClick={() => void load(cursor)} type="button">Load more</button>}
      </main>
      {modalOpen && <InviteUserModal open hospitalName={hospitalName} onClose={() => { setModalOpen(false); setActionError(null); }} onSubmit={(input) => void send(input)} submitting={busy} error={actionError} />}
    </div>
  );
}
