import { apiGet, ApiClientError } from "@/lib/api-client";

export interface AuditEntry {
  id: string;
  occurredAt: string;
  userId: string | null;
  role: string | null;
  hospitalId: string | null;
  sessionId: string | null;
  action: string;
  itemType: string;
  itemId: string | null;
  patientId: string | null;
  changes: unknown;
  interface: string | null;
  device: string | null;
  ipAddress: string | null;
  /** Display name of the acting user, resolved by the backend. */
  actorName?: string | null;
  /** Readable user, invitation, patient or hospital label for the item. */
  targetLabel?: string | null;
  /** "Name · HN …" of the related patient at this hospital. */
  patientLabel?: string | null;
}

export interface AuditFilters {
  from: string;
  to: string;
  cursor?: string;
  limit?: number;
}

export const HOSPITAL_AUDIT_PAGE_SIZE = 15;

const BASE = "/hospital-admin/audit-logs";

function query(filters: AuditFilters): string {
  const params = new URLSearchParams({ from: filters.from, to: filters.to });
  if (filters.cursor) params.set("cursor", filters.cursor);
  if (filters.limit) params.set("limit", String(filters.limit));
  return params.toString();
}

export function listAuditLogs(filters: AuditFilters): Promise<{ items: AuditEntry[]; nextCursor: string | null }> {
  return apiGet(`${BASE}?${query(filters)}`);
}

export async function exportAuditLogs(filters: AuditFilters): Promise<void> {
  const baseUrl = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001").replace(/\/+$/, "");
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/v1${BASE}/export?${query(filters)}`, {
      credentials: "include",
    });
  } catch {
    throw new ApiClientError("Can't reach the server. Check your connection and try again.", "network");
  }
  if (!response.ok) {
    const message = response.status === 413
      ? "Too many rows. Narrow the date range or filters."
      : `Export failed (${response.status}).`;
    throw new ApiClientError(message, response.status === 401 || response.status === 403 ? "unauthorized" : "http", response.status);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `Naillog_audit_log_${bangkokDay(new Date())}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function bangkokDay(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);
}
