import type { SystemAuditLog } from "@/features/audit/api/system-audit";

/**
 * Turns raw system-admin audit rows (BR-09) into readable text for the
 * audit-log table. Clinical (patient-record) rows are never described in
 * detail: system admins must not see patient information (BR-02).
 */

export const ROLE_LABELS: Record<string, string> = {
  system_admin: "System admin",
  hospital_admin: "Hospital admin",
  hospital_staff: "Hospital staff",
  doctor: "Doctor",
};

export const ACTION_LABELS: Record<string, string> = {
  CREATED: "Created",
  UPDATED: "Updated",
  SOFT_DELETED: "Deleted",
  RESTORED: "Restored",
  ROLE_ADDED: "Role added",
  ROLE_REMOVED: "Role removed",
  INVITATION_SENT: "Invitation sent",
  INVITATION_RESENT: "Invitation resent",
  INVITATION_REVOKED: "Invitation revoked",
  INVITATION_ACCEPTED: "Invitation accepted",
  LOGIN: "Signed in",
  LOGIN_FAILED: "Sign-in failed",
  LOGOUT: "Signed out",
  SWITCHED_HOSPITAL: "Switched hospital",
  SWITCHED_ROLE: "Switched role",
  PASSWORD_CHANGED: "Password changed",
  PASSWORD_RESET_REQUESTED: "Reset requested",
  PASSWORD_RESET: "Password reset",
  ADMIN_HANDOFF_ISSUED: "Opened admin web",
  ADMIN_HANDOFF_EXCHANGED: "Opened admin web",
  VIEW: "Viewed",
  PRINT: "Printed",
  EXPORT: "Exported",
  BACKUP_STARTED: "Backup started",
};

const INTERFACE_LABELS: Record<string, string> = {
  system_admin_web: "System admin web",
  hospital_admin_web: "Hospital admin web",
  app: "Naillog app",
};

const ITEM_TYPE_LABELS: Record<string, string> = {
  authentication: "Sign-in",
  session: "Sign-in",
  user: "User",
  hospital: "Hospital",
  invitation: "Invitation",
  audit_log: "Audit log",
  backup: "Backup",
  patient: "Clinical record",
  photo_log: "Clinical record",
  photo: "Clinical record",
  note: "Clinical record",
  consent: "Clinical record",
};

const BACKUP_TYPE_LABELS: Record<string, string> = {
  full: "Full backup",
  database: "Database backup",
  photo_storage: "Photo storage backup",
};

const FIELD_LABELS: Record<string, string> = {
  nameEn: "name",
  address: "address",
  phone: "phone",
  phoneNumber: "phone",
  status: "status",
  reason: "reason",
  title: "title",
  firstName: "first name",
  lastName: "last name",
  gender: "gender",
  medicalLicenseNumber: "medical licence",
  email: "email",
  timezone: "time zone",
};

const CLINICAL_ITEM_TYPES = new Set(["patient", "photo_log", "photo", "note", "consent"]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Bangkok",
});
const dayFormatter = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeZone: "Asia/Bangkok",
});

export function formatAuditTime(value: string): string {
  return dateFormatter.format(new Date(value));
}

export function isClinicalAuditEvent(event: SystemAuditLog): boolean {
  return Boolean(event.patientId) || CLINICAL_ITEM_TYPES.has(event.itemType);
}

export function roleLabel(role: unknown): string {
  return typeof role === "string" ? ROLE_LABELS[role] ?? humanize(role) : "Unknown role";
}

export function interfaceLabel(value: string | null): string {
  return value ? INTERFACE_LABELS[value] ?? humanize(value) : "Naillog";
}

export function humanize(value: string): string {
  const spaced = value.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

export function rolesText(value: unknown): string | null {
  const roles = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  const labels = roles.map(roleLabel);
  if (labels.length === 0) return null;
  if (labels.length === 1) return labels[0];
  return `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "empty";
  if (value === "[redacted]") return "(hidden)";
  if (typeof value === "string") {
    if (ISO_DATE_PATTERN.test(value)) return formatAuditTime(value);
    return `"${value}"`;
  }
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(formatValue).join(", ");
  return "updated";
}

/** Fields that only make sense as internal identifiers or hashes. */
function isInternalField(field: string, value: unknown): boolean {
  return (
    /(Id|Hash|Ids)$/.test(field) ||
    field === "id" ||
    (typeof value === "string" && UUID_PATTERN.test(value))
  );
}

interface FieldChange {
  field: string;
  from: unknown;
  to: unknown;
}

/**
 * Supports both audit change shapes used by the backend:
 * `{ old: {...}, new: {...} }` and per-field `{ field: { old, new } }`.
 */
function fieldChanges(changes: unknown): FieldChange[] {
  const value = record(changes);
  if (!value) return [];
  const before = record(value.old);
  const after = record(value.new);
  if (before || after) {
    const fields = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
    return [...fields]
      .filter((field) => JSON.stringify(before?.[field]) !== JSON.stringify(after?.[field]))
      .map((field) => ({ field, from: before?.[field], to: after?.[field] }));
  }
  return Object.entries(value).flatMap(([field, entry]) => {
    const diff = record(entry);
    return diff && ("old" in diff || "new" in diff)
      ? [{ field, from: diff.old, to: diff.new }]
      : [];
  });
}

export function describeFieldChanges(changes: unknown): string | null {
  const parts = fieldChanges(changes)
    .filter(({ field, from, to }) => !isInternalField(field, to) && !isInternalField(field, from))
    .map(({ field, from, to }) => {
      const label = FIELD_LABELS[field] ?? humanize(field).toLowerCase();
      return `${label} from ${formatValue(from)} to ${formatValue(to)}`;
    });
  return parts.length ? `Changed ${parts.join("; ")}.` : null;
}

/** Last-resort summary of plain key/value changes, never raw JSON. */
export function describePlainChanges(changes: unknown): string | null {
  const value = record(changes);
  if (!value) return typeof changes === "string" ? changes : null;
  const parts = Object.entries(value)
    .filter(([field, entry]) => !isInternalField(field, entry) && (typeof entry !== "object" || Array.isArray(entry) || entry === null))
    .map(([field, entry]) => `${FIELD_LABELS[field] ?? humanize(field).toLowerCase()}: ${formatValue(entry)}`);
  return parts.length ? `${parts.join("; ")}.` : null;
}

export interface AuditActor {
  name: string;
  context: string;
}

export function describeActor(event: SystemAuditLog): AuditActor {
  const name = event.actorName ?? (event.userId ? "Unknown user" : "System");
  const role = event.role ? roleLabel(event.role) : event.userId ? "Not signed in" : "Automatic";
  const hospital = event.role && event.role !== "system_admin" ? event.hospitalName : null;
  return { name, context: hospital ? `${role} · ${hospital}` : role };
}

export function describeTarget(event: SystemAuditLog): string {
  if (isClinicalAuditEvent(event)) return "Clinical record";
  const type = ITEM_TYPE_LABELS[event.itemType] ?? humanize(event.itemType);
  let label: string | null = event.targetLabel;
  if (event.itemType === "session" || event.itemType === "authentication") {
    label = interfaceLabel(event.interface);
  } else if (event.itemType === "backup") {
    const backupType = text(record(event.changes)?.backupType);
    label = backupType ? BACKUP_TYPE_LABELS[backupType] ?? humanize(backupType) : null;
  } else if (event.itemType === "audit_log") {
    return "Audit log";
  } else if (!label && event.itemId) {
    label = event.itemType === "hospital" || event.itemType === "user" ? "Unknown or removed" : null;
  }
  return label ? `${type} · ${label}` : type;
}

function targetName(event: SystemAuditLog, fallback: string): string {
  return event.targetLabel ?? fallback;
}

function atHospital(event: SystemAuditLog, hospital?: string | null): string {
  const name = hospital ?? event.hospitalName;
  return name ? ` at ${name}` : "";
}

export function describeDetails(event: SystemAuditLog): string {
  if (isClinicalAuditEvent(event)) {
    const verb = ACTION_LABELS[event.action] ?? humanize(event.action);
    return `${verb} a clinical record${atHospital(event)}. Record details are hidden from system admins.`;
  }

  const changes = record(event.changes);
  const where = interfaceLabel(event.interface);

  switch (event.action) {
    case "LOGIN":
      return `Signed in to the ${where}${atHospital(event)}.`;
    case "LOGOUT":
      return `Signed out of the ${where}.`;
    case "LOGIN_FAILED":
      return `A sign-in attempt on the ${where} failed.`;
    case "SWITCHED_HOSPITAL":
      return `Switched to ${event.itemType === "hospital" ? targetName(event, event.hospitalName ?? "another hospital") : event.hospitalName ?? "another hospital"}.`;
    case "SWITCHED_ROLE":
      return `Switched role to ${roleLabel(record(changes?.new)?.role ?? event.role)}${atHospital(event)}.`;
    case "ROLE_ADDED":
    case "ROLE_REMOVED": {
      const role = roleLabel(changes?.role);
      const hospital = changes?.role === "system_admin" ? "" : atHospital(event);
      const person = targetName(event, "a user");
      return event.action === "ROLE_ADDED"
        ? `Gave the ${role} role to ${person}${hospital}.`
        : `Removed the ${role} role from ${person}${hospital}.`;
    }
    case "INVITATION_SENT": {
      const email = text(changes?.email) ?? targetName(event, "a new user");
      const roles = rolesText(changes?.roles);
      const expires = text(changes?.expiresAt);
      return `Invited ${email}${roles ? ` as ${roles}` : ""}${atHospital(event)}.${expires ? ` The link expires on ${dayFormatter.format(new Date(expires))}.` : ""}`;
    }
    case "INVITATION_RESENT": {
      const expires = text(changes?.expiresAt);
      return `Resent the invitation to ${targetName(event, "the invitee")}.${expires ? ` The new link expires on ${dayFormatter.format(new Date(expires))}.` : ""}`;
    }
    case "INVITATION_REVOKED":
      return `Revoked the invitation for ${targetName(event, "the invitee")}.`;
    case "INVITATION_ACCEPTED": {
      const roles = rolesText(changes?.roles);
      return `Accepted the invitation${roles ? ` and joined as ${roles}` : ""}${atHospital(event)}.`;
    }
    case "PASSWORD_CHANGED":
      return "Changed their password.";
    case "PASSWORD_RESET_REQUESTED":
      return "Requested a password reset email.";
    case "PASSWORD_RESET":
      return "Reset their password using an email link.";
    case "ADMIN_HANDOFF_ISSUED":
      return `Opened the Hospital admin web from the Naillog app${atHospital(event)}.`;
    case "ADMIN_HANDOFF_EXCHANGED":
      return `Signed in to the Hospital admin web from the Naillog app${atHospital(event)}.`;
    case "BACKUP_STARTED": {
      const backupType = text(changes?.backupType);
      const trigger = changes?.triggerType === "scheduled" ? "on schedule" : "on demand";
      return `Started a ${backupType ? (BACKUP_TYPE_LABELS[backupType] ?? humanize(backupType)).toLowerCase() : "backup"} ${trigger}.`;
    }
    case "EXPORT":
      if (event.itemType === "audit_log") {
        const count = typeof changes?.rowCount === "number" ? changes.rowCount : null;
        return `Exported ${count === null ? "the audit log" : `${count.toLocaleString("en-GB")} audit event${count === 1 ? "" : "s"}`} to CSV.`;
      }
      break;
    case "CREATED": {
      const created = record(changes?.new);
      const name = text(created?.nameEn) ?? event.targetLabel;
      const type = (ITEM_TYPE_LABELS[event.itemType] ?? humanize(event.itemType)).toLowerCase();
      return name ? `Created ${type} "${name}".` : `Created a ${type}.`;
    }
    case "SOFT_DELETED": {
      const type = (ITEM_TYPE_LABELS[event.itemType] ?? humanize(event.itemType)).toLowerCase();
      const name = text(record(changes?.old)?.nameEn) ?? event.targetLabel;
      const reason = text(record(changes?.new)?.reason);
      return `Deleted ${type}${name ? ` "${name}"` : ""}.${reason ? ` Reason: ${reason}.` : ""}`;
    }
    case "RESTORED": {
      const type = (ITEM_TYPE_LABELS[event.itemType] ?? humanize(event.itemType)).toLowerCase();
      return `Restored ${type}${event.targetLabel ? ` "${event.targetLabel}"` : ""}.`;
    }
    case "UPDATED":
      return describeFieldChanges(event.changes) ?? "Updated details; no visible fields changed.";
    default:
      break;
  }

  return (
    describeFieldChanges(event.changes) ??
    describePlainChanges(event.changes) ??
    `${ACTION_LABELS[event.action] ?? humanize(event.action)}.`
  );
}
