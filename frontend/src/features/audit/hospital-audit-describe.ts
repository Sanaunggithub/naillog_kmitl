import type { AuditEntry } from "./api/hospital-audit";
import {
  ACTION_LABELS,
  describeFieldChanges,
  describePlainChanges,
  humanize,
  interfaceLabel,
  record,
  roleLabel,
  rolesText,
  text,
} from "./system-audit-describe";

/**
 * Readable text for hospital-admin audit rows (BR-09). Unlike the system-admin
 * view, hospital admins may see their own hospital's patient records, so
 * clinical rows name the patient (resolved by the backend within this
 * hospital only, BR-02).
 */

const ITEM_TYPE_LABELS: Record<string, string> = {
  authentication: "Sign-in",
  session: "Sign-in",
  user: "User",
  hospital: "Hospital",
  invitation: "Invitation",
  audit_log: "Audit log",
  patient: "Patient",
  photo_log: "Photo log",
  photo: "Photo",
  note: "Note",
  consent: "Consent",
};

const RECORD_ITEM_TYPES = new Set(["photo_log", "photo", "note", "consent"]);

const dayFormatter = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Bangkok" });

function typeLabel(itemType: string): string {
  return ITEM_TYPE_LABELS[itemType] ?? humanize(itemType);
}

export function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? humanize(action);
}

export interface HospitalAuditActor {
  name: string;
  context: string;
}

export function describeActor(entry: AuditEntry): HospitalAuditActor {
  const name = entry.actorName ?? (entry.userId ? "Unknown user" : "System");
  const context = entry.role ? roleLabel(entry.role) : entry.userId ? "Not signed in" : "Automatic";
  return { name, context };
}

export function describeTarget(entry: AuditEntry, hospitalName: string): string {
  const type = typeLabel(entry.itemType);
  switch (entry.itemType) {
    case "session":
    case "authentication":
      return `${type} · ${interfaceLabel(entry.interface)}`;
    case "audit_log":
      return type;
    case "hospital":
      return `${type} · ${entry.targetLabel ?? hospitalName}`;
    case "patient":
      return `${type} · ${entry.targetLabel ?? entry.patientLabel ?? "Unknown or removed"}`;
    default:
      break;
  }
  if (RECORD_ITEM_TYPES.has(entry.itemType)) {
    return entry.patientLabel ? `${type} · ${entry.patientLabel}` : type;
  }
  if (entry.targetLabel) return `${type} · ${entry.targetLabel}`;
  return entry.itemId && (entry.itemType === "user" || entry.itemType === "invitation") ? `${type} · Unknown or removed` : type;
}

function name(entry: AuditEntry, fallback: string): string {
  return entry.targetLabel ?? fallback;
}

function reasonSuffix(changes: Record<string, unknown> | null): string {
  const reason = text(record(changes?.new)?.reason) ?? text(changes?.reason);
  return reason ? ` Reason: ${reason}.` : "";
}

export function describeDetails(entry: AuditEntry, hospitalName: string): string {
  const changes = record(entry.changes);
  const where = interfaceLabel(entry.interface);
  const type = typeLabel(entry.itemType).toLowerCase();
  const patient = entry.patientLabel ? ` for ${entry.patientLabel}` : "";

  switch (entry.action) {
    case "LOGIN":
      return `Signed in to the ${where}.`;
    case "LOGOUT":
      return `Signed out of the ${where}.`;
    case "LOGIN_FAILED":
      return `A sign-in attempt on the ${where} failed.`;
    case "SWITCHED_HOSPITAL":
      return `Switched to ${hospitalName}.`;
    case "SWITCHED_ROLE":
      return `Switched role to ${roleLabel(record(changes?.new)?.role ?? entry.role)}.`;
    case "ROLE_ADDED":
      return `Gave the ${roleLabel(changes?.role)} role to ${name(entry, "a user")}.`;
    case "ROLE_REMOVED":
      return `Removed the ${roleLabel(changes?.role)} role from ${name(entry, "a user")}.`;
    case "INVITATION_SENT": {
      const email = text(changes?.email) ?? name(entry, "a new user");
      const roles = rolesText(changes?.roles);
      const expires = text(changes?.expiresAt);
      return `Invited ${email}${roles ? ` as ${roles}` : ""}.${expires ? ` The link expires on ${dayFormatter.format(new Date(expires))}.` : ""}`;
    }
    case "INVITATION_RESENT":
      return `Resent the invitation to ${name(entry, "the invitee")}.`;
    case "INVITATION_REVOKED":
      return `Revoked the invitation for ${name(entry, "the invitee")}.`;
    case "INVITATION_ACCEPTED": {
      const roles = rolesText(changes?.roles);
      return `Accepted the invitation${roles ? ` and joined as ${roles}` : ""}.`;
    }
    case "PASSWORD_CHANGED":
      return "Changed their password.";
    case "ADMIN_HANDOFF_ISSUED":
    case "ADMIN_HANDOFF_EXCHANGED":
      return "Opened the Hospital admin web from the Naillog app.";
    case "VIEW":
      return `Viewed ${entry.itemType === "patient" ? name(entry, "a patient") : `a ${type}${patient}`}.`;
    case "PRINT":
      return `Printed ${entry.itemType === "patient" ? name(entry, "a patient record") : `a ${type}${patient}`}.`;
    case "EXPORT":
      if (entry.itemType === "audit_log") {
        const count = typeof changes?.rowCount === "number" ? changes.rowCount : null;
        return `Exported ${count === null ? "the audit log" : `${count.toLocaleString("en-GB")} audit event${count === 1 ? "" : "s"}`} to CSV.`;
      }
      if (entry.itemType === "patient" && changes?.kind === "photo_export") {
        const count = typeof changes.photoCount === "number" ? changes.photoCount : null;
        const period = typeof changes.from === "string" && typeof changes.to === "string" ? ` taken ${changes.from} to ${changes.to}` : "";
        return `Exported ${count === null ? "photos" : `${count} photo${count === 1 ? "" : "s"}`} of ${name(entry, "a patient")}${period} as a ZIP.`;
      }
      return `Exported ${entry.itemType === "patient" ? name(entry, "a patient record") : `a ${type}${patient}`}.`;
    case "CREATED":
      if (entry.itemType === "patient") return `Added patient ${name(entry, "")}`.trim() + ".";
      return `Created a ${type}${patient}.`;
    case "SOFT_DELETED":
      if (entry.itemType === "patient") return `Deleted patient ${name(entry, "")}`.trim() + `.${reasonSuffix(changes)}`;
      return `Deleted a ${type}${patient}.${reasonSuffix(changes)}`;
    case "RESTORED":
      if (entry.itemType === "patient") return `Restored patient ${name(entry, "")}`.trim() + ".";
      return `Restored a ${type}${patient}.`;
    case "UPDATED":
      return describeFieldChanges(entry.changes) ?? "Updated details; no visible fields changed.";
    default:
      break;
  }
  return describeFieldChanges(entry.changes) ?? describePlainChanges(entry.changes) ?? `${actionLabel(entry.action)}.`;
}
