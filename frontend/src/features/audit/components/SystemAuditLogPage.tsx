"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AdminSidebar,
  type AdminNavItem,
} from "@/components/layouts/admin-sidebar";
import {
  exportSystemAuditLogs,
  listSystemAuditLogs,
  SYSTEM_AUDIT_PAGE_SIZE,
  type SystemAuditFilters,
  type SystemAuditLog,
} from "@/features/audit/api/system-audit";
import { ApiClientError } from "@/lib/api-client";

const NAV_ITEMS: AdminNavItem[] = [
  { label: "Hospitals", href: "/system-admin/hospitals", icon: "hospitals" },
  {
    label: "Users & admin roles",
    href: "/system-admin/users",
    icon: "roles",
  },
  { label: "Invitations", href: "/system-admin/invitations", icon: "mail" },
  { label: "Backups", href: "/system-admin/backups", icon: "backups" },
  { label: "Audit log", href: "/system-admin/audit-log", icon: "audit" },
];

const CATEGORIES = [
  "All",
  "Users & roles",
  "Invitations",
  "Hospitals",
  "Backups",
  "Records & access",
] as const;

type AuditFilter = (typeof CATEGORIES)[number];

function SearchIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-[15px] shrink-0 text-[#746d67]"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeWidth="1.7"
      viewBox="0 0 24 24"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </svg>
  );
}

function ExportIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-[14px]"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.7"
      viewBox="0 0 24 24"
    >
      <path d="M12 3v12m0 0 4-4m-4 4-4-4M5 17v3h14v-3" />
    </svg>
  );
}

const roleLabels: Record<string, string> = {
  system_admin: "System admin",
  hospital_admin: "Hospital admin",
  hospital_staff: "Hospital staff",
  doctor: "Doctor",
};

const itemLabels: Record<string, string> = {
  authentication: "Authentication",
  session: "Session",
  user: "User",
  hospital: "Hospital",
  invitation: "Invitation",
  patient: "Clinical record",
  photo_log: "Clinical record",
  photo: "Clinical record",
  note: "Clinical record",
  consent: "Clinical record",
  audit_log: "Audit log",
  backup: "Backup",
};

const actionLabels: Record<string, string> = {
  CREATED: "Created",
  UPDATED: "Updated",
  SOFT_DELETED: "Soft deleted",
  RESTORED: "Restored",
  ROLE_ADDED: "Role added",
  ROLE_REMOVED: "Role removed",
  INVITATION_SENT: "Invitation sent",
  INVITATION_RESENT: "Invitation resent",
  INVITATION_REVOKED: "Invitation revoked",
  INVITATION_ACCEPTED: "Invitation accepted",
  LOGIN: "Login",
  LOGIN_FAILED: "Login failed",
  LOGOUT: "Logout",
  SWITCHED_HOSPITAL: "Switched hospital",
  SWITCHED_ROLE: "Switched role",
  PASSWORD_CHANGED: "Password changed",
  PASSWORD_RESET_REQUESTED: "Password reset requested",
  PASSWORD_RESET: "Password reset",
  ADMIN_HANDOFF_ISSUED: "Admin handoff issued",
  ADMIN_HANDOFF_EXCHANGED: "Admin handoff exchanged",
  VIEW: "Viewed",
  PRINT: "Printed",
  EXPORT: "Exported",
  BACKUP_STARTED: "Backup started",
};

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Bangkok",
});

function getCategory(event: SystemAuditLog): AuditFilter {
  if (event.itemType === "invitation") return "Invitations";
  if (event.itemType === "hospital") return "Hospitals";
  if (event.itemType === "backup") return "Backups";
  if (["user", "authentication", "session"].includes(event.itemType)) {
    return "Users & roles";
  }
  return "Records & access";
}

function isClinicalAuditEvent(event: SystemAuditLog): boolean {
  return (
    Boolean(event.patientId) ||
    ["patient", "photo_log", "photo", "note", "consent"].includes(event.itemType)
  );
}

function getItemLabel(event: SystemAuditLog): string {
  if (isClinicalAuditEvent(event)) return "Clinical record activity";
  const label = itemLabels[event.itemType] ?? event.itemType;
  return event.itemId ? `${label} · ${event.itemId}` : label;
}

function getChangeLabel(event: SystemAuditLog): string {
  if (isClinicalAuditEvent(event)) {
    return "Record details are hidden from system admins.";
  }
  if (event.changes === undefined || event.changes === null) return "—";
  if (typeof event.changes === "string") return event.changes;
  return JSON.stringify(event.changes) ?? "—";
}

function actionBadgeColor(action: string) {
  if (["CREATED", "RESTORED", "INVITATION_ACCEPTED"].includes(action)) {
    return "bg-[#e3f4e4] text-[#278044]";
  }
  if (["SOFT_DELETED", "ROLE_REMOVED", "INVITATION_REVOKED"].includes(action)) {
    return "bg-[#ffe8e6] text-[#c4342b]";
  }
  if (["ROLE_ADDED", "INVITATION_SENT", "INVITATION_RESENT"].includes(action)) {
    return "bg-[#e5f0ff] text-[#3475c5]";
  }
  if (action === "BACKUP_STARTED") return "bg-[#ffe8e6] text-[#c4342b]";
  return "bg-[#fbebe2] text-[#c75100]";
}

function getDateFilters(dateRange: string): Pick<SystemAuditFilters, "from" | "to"> {
  if (dateRange === "All time") return {};
  const days = Number.parseInt(dateRange.match(/\d+/)?.[0] ?? "30", 10);
  const to = new Date();
  const from = new Date(to);
  from.setDate(from.getDate() - days);
  return { from: from.toISOString(), to: to.toISOString() };
}

export default function SystemAuditLogPage() {
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<AuditFilter>("All");
  const [dateRange, setDateRange] = useState("Last 30 days");
  const [auditLogs, setAuditLogs] = useState<SystemAuditLog[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [pageCursors, setPageCursors] = useState<(string | null)[]>([null]);
  const [pageIndex, setPageIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const dateFilters = useMemo(() => getDateFilters(dateRange), [dateRange]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setListError(null);
    setAuditLogs([]);
    setNextCursor(null);

    listSystemAuditLogs({
      ...dateFilters,
      cursor: pageCursors[pageIndex] ?? undefined,
      limit: SYSTEM_AUDIT_PAGE_SIZE,
    })
      .then((result) => {
        if (!active) return;
        setAuditLogs(result.items);
        setNextCursor(result.nextCursor);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setListError(
          loadError instanceof ApiClientError
            ? loadError.message
            : "Couldn't load audit events. Please try again.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [dateFilters, pageCursors, pageIndex, retryKey]);

  const goToNextPage = useCallback(() => {
    if (!nextCursor || loading) return;
    setPageCursors((current) => [
      ...current.slice(0, pageIndex + 1),
      nextCursor,
    ]);
    setPageIndex((current) => current + 1);
  }, [loading, nextCursor, pageIndex]);

  const goToPreviousPage = useCallback(() => {
    if (pageIndex === 0 || loading) return;
    setPageIndex((current) => current - 1);
  }, [loading, pageIndex]);

  async function exportCsv() {
    setExporting(true);
    setExportError(null);
    setExportNotice(null);
    try {
      const file = await exportSystemAuditLogs(dateFilters);
      const url = URL.createObjectURL(file.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.filename ?? "naillog-system-audit-log.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      setExportNotice(
        query.trim() || activeFilter !== "All"
          ? "CSV export uses the selected date range; search and category filters only affect the visible list."
          : "CSV export downloaded.",
      );
    } catch (exportFailure) {
      setExportError(
        exportFailure instanceof ApiClientError
          ? exportFailure.message
          : "Couldn't export the audit log. Please try again.",
      );
    } finally {
      setExporting(false);
    }
  }

  const events = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return auditLogs.filter((event) => {
      const action = actionLabels[event.action] ?? event.action;
      const item = getItemLabel(event);
      const role = event.role ? roleLabels[event.role] ?? event.role : "";
      const user = event.userId ?? "System";
      const matchesQuery =
        normalizedQuery.length === 0 ||
        [
          dateFormatter.format(new Date(event.occurredAt)),
          user,
          role,
          action,
          item,
          getChangeLabel(event),
        ]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery);
      const matchesFilter =
        activeFilter === "All" || getCategory(event) === activeFilter;

      return matchesQuery && matchesFilter;
    });
  }, [activeFilter, auditLogs, query]);

  return (
    <div className="flex min-h-screen bg-[#faf8f5] max-md:flex-col">
      <AdminSidebar
        activeHref="/system-admin/audit-log"
        navItems={NAV_ITEMS}
        sectionLabel="System admin"
        workspaceName="Naillog platform"
      />

      <main className="min-w-0 flex-1 px-[26px] pb-10 pt-[27px] max-md:px-4 max-md:pt-5">
        <header className="flex items-start justify-between gap-5">
          <div>
            <h1 className="text-[22px] font-semibold leading-[1.2] tracking-[-0.025em] text-[#211b17]">
              Audit log
            </h1>
            <p className="mt-[4px] text-[12px] text-[#716a65]">
              Administrative changes across the Naillog platform
            </p>
          </div>
          <button
            className="inline-flex h-[37px] shrink-0 items-center gap-[8px] rounded-[10px] border border-[#e4dfdb] bg-white px-[13px] text-[11px] font-semibold text-[#211b17] transition hover:bg-[#f7f4f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
            disabled={exporting}
            onClick={() => void exportCsv()}
            type="button"
          >
            <ExportIcon />
            {exporting ? "Exporting..." : "Export CSV"}
          </button>
        </header>

        {exportError && (
          <p className="mt-[12px] text-[12px] text-red-700" role="alert">
            {exportError}
          </p>
        )}
        {exportNotice && (
          <p className="mt-[12px] text-[12px] text-[#357342]" role="status">
            {exportNotice}
          </p>
        )}

        <section
          aria-label="Filter audit events"
          className="mt-[14px] flex flex-wrap items-center gap-[6px]"
        >
          <label className="flex h-[34px] w-[278px] max-w-full items-center gap-[9px] rounded-[10px] border border-[#e4dfdb] bg-white px-[12px] focus-within:border-[#c95708] focus-within:ring-2 focus-within:ring-[#c95708]/15">
            <SearchIcon />
            <span className="sr-only">Search audit log</span>
            <input
              className="min-w-0 flex-1 bg-transparent text-[12px] text-[#211b17] outline-none placeholder:text-[#85807c]"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="User, hospital or item"
              type="search"
              value={query}
            />
          </label>

          <div
            aria-label="Filter by category"
            className="flex flex-wrap gap-[5px]"
          >
            {CATEGORIES.map((category) => {
              const isActive = category === activeFilter;

              return (
                <button
                  aria-pressed={isActive}
                  className={`h-[30px] rounded-full border px-[11px] text-[10px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] ${
                    isActive
                      ? "border-[#211b17] bg-[#211b17] text-white"
                      : "border-[#e4dfdb] bg-white text-[#5e5752] hover:border-[#c8bfb8] hover:bg-[#fdfcfa]"
                  }`}
                  key={category}
                  onClick={() => setActiveFilter(category)}
                  type="button"
                >
                  {category}
                </button>
              );
            })}
          </div>

          <label className="ml-auto">
            <span className="sr-only">Date range</span>
            <select
              className="h-[30px] cursor-pointer rounded-[9px] border border-[#e4dfdb] bg-white px-[10px] text-[10px] font-semibold text-[#38322e] outline-none focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15"
              disabled={loading}
              onChange={(event) => {
                setDateRange(event.target.value);
                setPageCursors([null]);
                setPageIndex(0);
              }}
              value={dateRange}
            >
              <option>Last 7 days</option>
              <option>Last 30 days</option>
              <option>Last 90 days</option>
              <option>All time</option>
            </select>
          </label>
        </section>

        <p className="mt-[8px] text-[9px] text-[#827a74]">
          Showing up to {SYSTEM_AUDIT_PAGE_SIZE} events per page. Search and category filters apply to this page; CSV export includes all events in the selected date range.
        </p>

        <div className="mt-[13px] overflow-x-auto rounded-[13px] border border-[#e5dfdb] bg-white">
          <table className="w-full min-w-[900px] border-collapse text-left">
            <thead>
              <tr className="h-[35px] border-b border-[#e5dfdb] text-[9px] font-semibold uppercase tracking-[0.08em] text-[#756d67]">
                <th className="w-[14%] px-[13px]">When</th>
                <th className="w-[15%] px-[13px]">User</th>
                <th className="w-[16%] px-[13px]">Action</th>
                <th className="w-[24%] px-[13px]">Item</th>
                <th className="w-[31%] px-[13px]">Change</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td className="h-[100px] px-4 text-center text-[12px] text-[#827a74]" colSpan={5}>
                    Loading audit events...
                  </td>
                </tr>
              )}
              {events.map((event) => (
                <tr
                  className="min-h-[51px] border-b border-[#e5dfdb] last:border-b-0"
                  key={event.id}
                >
                  <td className="px-[13px] py-[9px] text-[10px] text-[#827a74]">
                    {dateFormatter.format(new Date(event.occurredAt))}
                  </td>
                  <td className="px-[13px] py-[9px]">
                    <p
                      className="text-[10px] font-semibold leading-[1.3] text-[#211b17]"
                      title={event.userId ?? undefined}
                    >
                      {event.userId ? `User ${event.userId.slice(0, 8)}` : "System"}
                    </p>
                    <p className="mt-[2px] text-[9px] leading-[1.3] text-[#827a74]">
                      {event.role ? roleLabels[event.role] ?? event.role : "No role"}
                    </p>
                  </td>
                  <td className="px-[13px] py-[9px]">
                    <span
                      className={`inline-block rounded-full px-[8px] py-[3px] text-[9px] font-semibold ${actionBadgeColor(event.action)}`}
                    >
                      {actionLabels[event.action] ?? event.action}
                    </span>
                  </td>
                  <td className="px-[13px] py-[9px] text-[10px] leading-[1.35] text-[#211b17]">
                    {getItemLabel(event)}
                  </td>
                  <td className="max-w-[450px] break-words px-[13px] py-[9px] text-[10px] leading-[1.4] text-[#756d67]">
                    {getChangeLabel(event)}
                  </td>
                </tr>
              ))}
              {listError && (
                <tr>
                  <td className="h-[70px] px-4 text-center text-[12px] text-red-700" colSpan={5}>
                    <p role="alert">{listError}</p>
                    <button
                      className="mt-[6px] rounded-[8px] border border-[#e4dfdb] px-[10px] py-[5px] font-semibold text-[#211b17]"
                      disabled={loading}
                      onClick={() => setRetryKey((key) => key + 1)}
                      type="button"
                    >
                      Retry
                    </button>
                  </td>
                </tr>
              )}
              {!loading && !listError && events.length === 0 && (
                <tr>
                  <td
                    className="h-[100px] px-4 text-center text-[12px] text-[#827a74]"
                    colSpan={5}
                  >
                    No audit events match your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <nav
          aria-label="Audit log pagination"
          className="mt-[12px] flex items-center justify-end gap-[10px]"
        >
          <button
            className="h-[34px] rounded-[9px] border border-[#e4dfdb] bg-white px-[14px] text-[10px] font-semibold text-[#211b17] transition hover:bg-[#f7f4f1] disabled:cursor-not-allowed disabled:opacity-50"
            disabled={loading || pageIndex === 0}
            onClick={goToPreviousPage}
            type="button"
          >
            Previous
          </button>
          <span aria-live="polite" className="text-[10px] text-[#756d67]">
            Page {pageIndex + 1}
          </span>
          <button
            className="h-[34px] rounded-[9px] border border-[#e4dfdb] bg-white px-[14px] text-[10px] font-semibold text-[#211b17] transition hover:bg-[#f7f4f1] disabled:cursor-not-allowed disabled:opacity-50"
            disabled={loading || !nextCursor}
            onClick={goToNextPage}
            type="button"
          >
            Next
          </button>
        </nav>
      </main>
    </div>
  );
}
