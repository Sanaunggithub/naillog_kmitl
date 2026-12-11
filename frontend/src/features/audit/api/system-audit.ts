import { apiGet, apiGetFile } from "@/lib/api-client";

export const SYSTEM_AUDIT_PAGE_SIZE = 20;

export type SystemAuditLog = {
  id: string;
  occurredAt: string;
  userId: string | null;
  /** Display name of the acting user (resolved by the backend). */
  actorName: string | null;
  role: string | null;
  hospitalId: string | null;
  hospitalName: string | null;
  sessionId: string | null;
  action: string;
  itemType: string;
  itemId: string | null;
  /** Readable name for user, hospital and invitation targets; otherwise null. */
  targetLabel: string | null;
  patientId: string | null;
  changes?: unknown;
  interface: string | null;
  device: string | null;
  ipAddress: string | null;
};

export type SystemAuditLogList = {
  items: SystemAuditLog[];
  nextCursor: string | null;
};

export type SystemAuditFilters = {
  from?: string;
  to?: string;
  hospitalId?: string;
  userId?: string;
  role?: string;
  action?: string;
  cursor?: string;
  limit?: number;
};

function buildQuery(filters: SystemAuditFilters, includePagination: boolean) {
  const params = new URLSearchParams();
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.hospitalId) params.set("hospitalId", filters.hospitalId);
  if (filters.userId) params.set("userId", filters.userId);
  if (filters.role) params.set("role", filters.role);
  if (filters.action) params.set("action", filters.action);
  if (includePagination) {
    if (filters.cursor) params.set("cursor", filters.cursor);
    params.set("limit", String(filters.limit ?? SYSTEM_AUDIT_PAGE_SIZE));
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function listSystemAuditLogs(
  filters: SystemAuditFilters = {},
): Promise<SystemAuditLogList> {
  return apiGet<SystemAuditLogList>(
    `/system-admin/audit-logs${buildQuery(filters, true)}`,
  );
}

export function exportSystemAuditLogs(
  filters: Omit<SystemAuditFilters, "cursor" | "limit"> = {},
): Promise<{ blob: Blob; filename: string | null }> {
  return apiGetFile(
    `/system-admin/audit-logs/export${buildQuery(filters, false)}`,
  );
}
