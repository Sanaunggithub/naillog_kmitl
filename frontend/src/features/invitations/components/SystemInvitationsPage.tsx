"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AdminSidebar, type AdminNavItem } from "@/components/layouts/admin-sidebar";
import { listSystemHospitals, type SystemHospital } from "@/features/hospitals/api/hospitals";
import {
  listSystemInvitations,
  resendSystemInvitation,
  revokeSystemInvitation,
  sendSystemInvitation,
  type SystemInvitation,
  type SystemInvitationInput,
} from "@/features/invitations/api/system-invitations";
import InviteSystemAdminModal from "@/features/invitations/components/InviteSystemAdminModal";
import { ApiClientError } from "@/lib/api-client";

const NAV_ITEMS: AdminNavItem[] = [
  { label: "Hospitals", href: "/system-admin/hospitals", icon: "hospitals" },
  { label: "Users & admin roles", href: "/system-admin/users", icon: "roles" },
  { label: "Invitations", href: "/system-admin/invitations", icon: "mail" },
  { label: "Backups", href: "/system-admin/backups", icon: "backups" },
  { label: "Audit log", href: "/system-admin/audit-log", icon: "audit" },
];

const ROLE_LABELS: Record<string, string> = {
  system_admin: "System admin",
  hospital_admin: "Hospital admin",
  doctor: "Doctor",
  hospital_staff: "Hospital staff",
};

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Bangkok",
});

export default function SystemInvitationsPage() {
  const router = useRouter();
  const [items, setItems] = useState<SystemInvitation[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [hospitals, setHospitals] = useState<SystemHospital[]>([]);
  const [hospitalsLoaded, setHospitalsLoaded] = useState(false);
  const [hospitalsLoading, setHospitalsLoading] = useState(false);
  const [hospitalsError, setHospitalsError] = useState<string | null>(null);

  const errorMessage = useCallback((error: unknown): string => {
    if (error instanceof ApiClientError) {
      if (error.status === 401 || error.status === 403) {
        setItems([]);
        setCursor(null);
      }
      if (error.status === 401) {
        router.replace("/system-admin");
        return "Your session has expired. Redirecting to login.";
      }
      if (error.status === 403) return "You do not have permission to manage invitations.";
      if (error.status === 404) return "The selected hospital or invitation no longer exists.";
      if (error.code === "ALREADY_HAS_ROLES") return "This person already has this role.";
      if (error.code === "ALREADY_MEMBER") return "This person already belongs to this hospital. Assign the role on the Users & admin roles page.";
      if (error.code === "INVALID_INVITATION_SCOPE") return "This role cannot be invited with the selected hospital.";
      if (error.code === "INVITATION_NOT_PENDING") return "This invitation is no longer pending.";
      return error.message;
    }
    return "An unexpected error occurred. Please try again.";
  }, [router]);

  const load = useCallback(async (next?: string) => {
    setLoading(true);
    setListError(null);
    try {
      const result = await listSystemInvitations(next);
      setItems((previous) => (next ? [...previous, ...result.items] : result.items));
      setCursor(result.nextCursor);
    } catch (error) {
      setListError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [errorMessage]);

  const loadHospitals = useCallback(async () => {
    setHospitalsLoading(true);
    setHospitalsError(null);
    try {
      const result = await listSystemHospitals();
      setHospitals(result.items.filter((hospital) => hospital.status === "active"));
      setHospitalsLoaded(true);
    } catch (error) {
      setHospitalsError(errorMessage(error));
    } finally {
      setHospitalsLoading(false);
    }
  }, [errorMessage]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (modalOpen && !hospitalsLoaded && !hospitalsLoading && !hospitalsError) {
      void loadHospitals();
    }
  }, [hospitalsError, hospitalsLoaded, hospitalsLoading, loadHospitals, modalOpen]);

  const closeModal = useCallback(() => {
    setModalOpen(false);
    setActionError(null);
    setHospitalsError(null);
  }, []);

  async function send(input: SystemInvitationInput) {
    setBusy(true);
    setActionError(null);
    setSuccess(null);
    try {
      await sendSystemInvitation(input);
      setModalOpen(false);
      setSuccess("Invitation sent successfully.");
      await load();
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function act(invitation: SystemInvitation, action: "resend" | "revoke") {
    if (action === "revoke" && !window.confirm(`Revoke the invitation for ${invitation.email}?`)) return;
    setBusy(true);
    setActionError(null);
    setSuccess(null);
    try {
      if (action === "resend") await resendSystemInvitation(invitation.id);
      else await revokeSystemInvitation(invitation.id);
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
        activeHref="/system-admin/invitations"
        navItems={NAV_ITEMS}
        sectionLabel="System admin"
        workspaceName="Naillog platform"
      />
      <main className="min-w-0 flex-1 px-[26px] pb-10 pt-[27px] max-md:px-4 max-md:pt-5">
        <header className="flex items-start justify-between gap-5">
          <div>
            <h1 className="text-[22px] font-semibold leading-[1.2] tracking-[-0.025em] text-[#211b17]">Invitations</h1>
            <p className="mt-[3px] text-[12px] text-[#716a65]">All hospitals · invite system admins and hospital admins</p>
          </div>
          <button
            className="inline-flex h-[38px] shrink-0 items-center rounded-[11px] bg-[#c75100] px-[16px] text-[11px] font-semibold text-white transition hover:bg-[#ae4700] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c75100] disabled:opacity-50"
            disabled={busy || loading}
            onClick={() => { setActionError(null); setSuccess(null); setModalOpen(true); }}
            type="button"
          >
            Invite admin
          </button>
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
                <tr>{["Email", "Roles", "Hospital", "Status", "Sender", "Sent date", "Expiry", "Actions"].map((heading) => <th className="whitespace-nowrap px-4 py-3" key={heading} scope="col">{heading}</th>)}</tr>
              </thead>
              <tbody>
                {items.map((invitation) => (
                  <tr className="border-t border-[#e5dfdb]" key={invitation.id}>
                    <td className="px-4 py-3">{invitation.email}</td>
                    <td className="px-4 py-3">{invitation.roles.map((role) => ROLE_LABELS[role] ?? role).join(", ")}</td>
                    <td className="px-4 py-3">{invitation.hospitalName ?? "Platform"}</td>
                    <td className="px-4 py-3">{invitation.status}</td>
                    <td className="px-4 py-3">{invitation.sender.name}</td>
                    <td className="whitespace-nowrap px-4 py-3">{dateFormatter.format(new Date(invitation.createdAt))}</td>
                    <td className="whitespace-nowrap px-4 py-3">{dateFormatter.format(new Date(invitation.expiresAt))}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {invitation.status === "pending" && <>
                        <button aria-label={`Resend invitation to ${invitation.email}`} className="mr-3 text-[#a94300] underline disabled:opacity-50" disabled={busy || loading} onClick={() => void act(invitation, "resend")} type="button">Resend</button>
                        <button aria-label={`Revoke invitation to ${invitation.email}`} className="text-red-700 underline disabled:opacity-50" disabled={busy || loading} onClick={() => void act(invitation, "revoke")} type="button">Revoke</button>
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
      {modalOpen && (
        <InviteSystemAdminModal
          error={actionError}
          hospitals={hospitals}
          hospitalsError={hospitalsError}
          hospitalsLoading={hospitalsLoading}
          onClose={closeModal}
          onRetryHospitals={() => void loadHospitals()}
          onSubmit={(input) => void send(input)}
          submitting={busy}
        />
      )}
    </div>
  );
}
