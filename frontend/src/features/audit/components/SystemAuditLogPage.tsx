"use client";

import { useMemo, useState } from "react";
import {
  AdminSidebar,
  type AdminNavItem,
} from "@/components/layouts/admin-sidebar";
import {
  SYSTEM_AUDIT_EVENTS,
} from "@/features/audit/data/system-audit-events";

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

function actionBadgeColor(action: string) {
  if (action.includes("Invitation accepted") || action.includes("created")) {
    return "bg-[#e3f4e4] text-[#278044]";
  }
  if (action.includes("revoked") || action.includes("removed")) {
    return "bg-[#ffe8e6] text-[#c4342b]";
  }
  if (action.includes("Role")) return "bg-[#e5f0ff] text-[#3475c5]";
  if (action.includes("Backup")) return "bg-[#ffe8e6] text-[#c4342b]";
  return "bg-[#fbebe2] text-[#c75100]";
}

function exportCsv(
  events: typeof SYSTEM_AUDIT_EVENTS,
) {
  const columns = ["When", "User", "Role", "Action", "Item", "Change"];
  const rows = events.map((event) => [
    event.timestamp,
    event.user,
    event.role,
    event.action,
    event.item,
    event.change,
  ]);
  const csv = [columns, ...rows]
    .map((row) =>
      row.map((value) => `"${value.replaceAll('"', '""')}"`).join(","),
    )
    .join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = "naillog-system-audit-log.csv";
  link.click();
  URL.revokeObjectURL(url);
}

export default function SystemAuditLogPage() {
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<AuditFilter>("All");
  const [dateRange, setDateRange] = useState("Last 30 days");

  const events = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return SYSTEM_AUDIT_EVENTS.filter((event) => {
      const matchesQuery =
        normalizedQuery.length === 0 ||
        [
          event.timestamp,
          event.user,
          event.role,
          event.action,
          event.item,
          event.change,
        ]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery);
      const matchesFilter =
        activeFilter === "All" || event.category === activeFilter;

      return matchesQuery && matchesFilter;
    });
  }, [activeFilter, query]);

  return (
    <div className="flex min-h-screen bg-[#faf8f5] max-md:flex-col">
      <AdminSidebar
        activeHref="/system-admin/audit-log"
        navItems={NAV_ITEMS}
        profileEmail="thanawat@naillog.app"
        profileInitials="TK"
        profileName="Thanawat Klaisi"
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
            onClick={() => exportCsv(events)}
            type="button"
          >
            <ExportIcon />
            Export CSV
          </button>
        </header>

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
              onChange={(event) => setDateRange(event.target.value)}
              value={dateRange}
            >
              <option>Last 7 days</option>
              <option>Last 30 days</option>
              <option>Last 90 days</option>
              <option>All time</option>
            </select>
          </label>
        </section>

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
              {events.map((event) => (
                <tr
                  className="min-h-[51px] border-b border-[#e5dfdb] last:border-b-0"
                  key={event.id}
                >
                  <td className="px-[13px] py-[9px] text-[10px] text-[#827a74]">
                    {event.timestamp}
                  </td>
                  <td className="px-[13px] py-[9px]">
                    <p className="text-[10px] font-semibold leading-[1.3] text-[#211b17]">
                      {event.user}
                    </p>
                    <p className="mt-[2px] text-[9px] leading-[1.3] text-[#827a74]">
                      {event.role}
                    </p>
                  </td>
                  <td className="px-[13px] py-[9px]">
                    <span
                      className={`inline-block rounded-full px-[8px] py-[3px] text-[9px] font-semibold ${actionBadgeColor(event.action)}`}
                    >
                      {event.action}
                    </span>
                  </td>
                  <td className="px-[13px] py-[9px] text-[10px] leading-[1.35] text-[#211b17]">
                    {event.item}
                  </td>
                  <td className="px-[13px] py-[9px] text-[10px] leading-[1.4] text-[#756d67]">
                    {event.change}
                  </td>
                </tr>
              ))}
              {events.length === 0 && (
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
      </main>
    </div>
  );
}
