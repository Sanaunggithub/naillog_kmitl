import type { AuditEntry } from "./api/hospital-audit";

export const CATEGORIES = ["All", "Users & roles", "Invitations", "Patients", "Logs, photos & notes"] as const;
export type AuditCategory = (typeof CATEGORIES)[number];

const roles: Record<string, string> = {
  hospital_admin: "Hospital admin", hospital_staff: "Hospital staff", doctor: "Doctor", system_admin: "System admin",
};

export function roleLabel(role: string | null): string {
  return role ? roles[role] ?? role : "-";
}

export function formatWhen(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok", day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(value));
}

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

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "-";
  if (value === "[redacted]") return "(hidden)";
  if (Array.isArray(value)) return value.length ? value.map(formatValue).join(", ") : "-";
  if (typeof value === "object") {
    return Object.entries(value).map(([key, item]) => `${humanize(key)}: ${formatValue(item)}`).join(", ") || "-";
  }
  if (typeof value === "string") return roles[value] ?? value;
  return String(value);
}

export function changeSummary(changes: unknown): string {
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) return "-";
  const entries = Object.entries(changes);
  if (!entries.length) return "-";
  return entries.map(([field, value]) => {
    const label = field.toLowerCase() === "hn" ? "HN" : humanize(field);
    if (value && typeof value === "object" && !Array.isArray(value) && ("old" in value || "new" in value)) {
      const diff = value as { old?: unknown; new?: unknown };
      return `${label}: ${formatValue(diff.old)} -> ${formatValue(diff.new)}`;
    }
    return `${label}: ${formatValue(value)}`;
  }).join("; ");
}

export function itemText(entry: AuditEntry, hospitalName?: string): string {
  if (entry.itemType === "hospital" && hospitalName && entry.itemId === entry.hospitalId) return hospitalName;
  if (entry.itemType === "invitation" && entry.changes && typeof entry.changes === "object" &&
      !Array.isArray(entry.changes) && "email" in entry.changes &&
      typeof entry.changes.email === "string" && entry.changes.email !== "[redacted]") {
    return entry.changes.email;
  }
  const name = humanize(entry.itemType);
  return entry.itemId ? `${name} · ${entry.itemId}` : name || "-";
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
