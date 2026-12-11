import type { AuditEntry } from "./api/hospital-audit";

export const CATEGORIES = ["All", "Users & roles", "Invitations", "Patients", "Logs, photos & notes"] as const;
export type AuditCategory = (typeof CATEGORIES)[number];

const actionLabels: Record<string, string> = {
  CREATED: "Created", UPDATED: "Updated", SOFT_DELETED: "Soft deleted", RESTORED: "Restored",
  ROLE_ADDED: "Role added", ROLE_REMOVED: "Role removed",
  INVITATION_SENT: "Invitation sent", INVITATION_RESENT: "Invitation resent",
  INVITATION_REVOKED: "Invitation revoked", INVITATION_ACCEPTED: "Invitation accepted",
};

export function actionDisplay(action: string, itemType: string): { label: string; kind: string } {
  const label = action === "UPDATED" && itemType === "note" ? "Edited"
    : action === "UPDATED" && itemType === "patient" ? "Information updated"
    : actionLabels[action] ?? humanize(action);
  const kind = action === "CREATED" || action === "RESTORED" || action === "INVITATION_ACCEPTED"
    ? "bg-[#e3f4e4] text-[#278044]"
    : action === "SOFT_DELETED" || action === "ROLE_REMOVED" || action === "INVITATION_REVOKED"
      ? "bg-[#ffe8e6] text-[#c4342b]"
      : action.startsWith("ROLE_") ? "bg-[#e5f0ff] text-[#3475c5]"
        : "bg-[#fbebe2] text-[#c75100]";
  return { label, kind };
}

function humanize(value: string): string {
  const text = value.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function isChangeEvent(entry: AuditEntry): boolean {
  return Object.hasOwn(actionLabels, entry.action);
}

export function matchesCategory(entry: AuditEntry, category: AuditCategory): boolean {
  if (category === "All") return true;
  if (category === "Invitations") return entry.itemType === "invitation" || entry.action.startsWith("INVITATION_");
  if (category === "Users & roles") return entry.itemType === "user" || entry.action.startsWith("ROLE_");
  if (category === "Patients") return ["patient", "consent"].includes(entry.itemType);
  return ["photo_log", "photo", "note"].includes(entry.itemType);
}
