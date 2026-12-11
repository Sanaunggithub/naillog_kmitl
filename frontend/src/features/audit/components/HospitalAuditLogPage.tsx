"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AdminSidebar, type AdminNavItem } from "@/components/layouts/admin-sidebar";
import { ApiClientError } from "@/lib/api-client";
import { bangkokDay, exportAuditLogs, listAuditLogs, type AuditEntry } from "../api/hospital-audit";
import { actionDisplay, CATEGORIES, changeSummary, formatWhen, isChangeEvent, itemText, matchesCategory, roleLabel, type AuditCategory } from "../format-audit";

const NAV_ITEMS: AdminNavItem[] = [
  { label: "Users", href: "/hospital-admin/users", icon: "users" },
  { label: "Invitations", href: "/hospital-admin/invitations", icon: "mail" },
  { label: "Patients", href: "/hospital-admin/patients", icon: "patients" },
  { label: "Hospital settings", href: "/hospital-admin/settings", icon: "settings" },
  { label: "Audit log", href: "/hospital-admin/audit-log", icon: "audit" },
];

function daysBefore(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

export default function HospitalAuditLogPage({ hospitalName, profileName, profileInitials }: {
  hospitalName: string; profileName: string; profileInitials: string;
}) {
  const router = useRouter();
  const [today] = useState(() => bangkokDay(new Date()));
  const [range, setRange] = useState("Last 30 days");
  const [customFrom, setCustomFrom] = useState(() => daysBefore(today, 29));
  const [customTo, setCustomTo] = useState(today);
  const [category, setCategory] = useState<AuditCategory>("All");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [items, setItems] = useState<AuditEntry[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const requestId = useRef(0);

  const fromDay = range === "Custom range" ? customFrom : daysBefore(today, Number(range.split(" ")[1]) - 1);
  const toDay = range === "Custom range" ? customTo : today;
  const validRange = Boolean(fromDay && toDay && fromDay <= toDay);
  const from = `${fromDay}T00:00:00+07:00`;
  const to = `${toDay}T23:59:59.999+07:00`;

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const errorMessage = useCallback((err: unknown) => {
    if (err instanceof ApiClientError) {
      if (err.status === 401) {
        requestId.current++;
        setLoading(false);
        setItems([]);
        setCursor(null);
        router.replace("/hospital-admin");
        return "Your session has expired. Redirecting to login.";
      }
      if (err.status === 403) {
        requestId.current++;
        setLoading(false);
        setItems([]);
        setCursor(null);
        return "You do not have permission to view this audit log.";
      }
      return err.message;
    }
    return "An unexpected error occurred. Please try again.";
  }, [router]);

  const load = useCallback(async (next?: string) => {
    const id = ++requestId.current;
    if (!validRange) {
      setLoading(false);
      setItems([]);
      setCursor(null);
      setError("Enter a valid date range.");
      return;
    }
    setLoading(true);
    setError(null);
    if (!next) { setItems([]); setCursor(null); }
    try {
      const result = await listAuditLogs({ from, to, limit: 20, ...(next ? { cursor: next } : {}) });
      if (requestId.current !== id) return;
      setItems((previous) => next ? [...previous, ...result.items] : result.items);
      setCursor(result.nextCursor);
    } catch (err) {
      if (requestId.current === id) setError(errorMessage(err));
    } finally {
      if (requestId.current === id) setLoading(false);
    }
  }, [from, to, validRange, errorMessage]);

  useEffect(() => {
    void load();
    return () => { requestId.current++; };
  }, [load, category, debouncedSearch]);

  const visible = useMemo(() => {
    const term = debouncedSearch.trim().toLowerCase();
    return items.filter((entry) => isChangeEvent(entry) && matchesCategory(entry, category) &&
      (!term || [entry.userId, entry.patientId, entry.itemId, itemText(entry, hospitalName), entry.itemType, entry.action, changeSummary(entry.changes)].join(" ").toLowerCase().includes(term)));
  }, [items, category, debouncedSearch, hospitalName]);

  async function exportCsv() {
    setExporting(true);
    setExportError(null);
    try {
      await exportAuditLogs({ from, to });
    } catch (err) {
      setExportError(errorMessage(err));
    } finally {
      setExporting(false);
    }
  }

  return <div className="flex min-h-screen bg-[#faf8f5] max-md:flex-col">
    <AdminSidebar activeHref="/hospital-admin/audit-log" footerLinkHref="/doctor"
      footerLinkLabel="Open Naillog app as Doctor" navItems={NAV_ITEMS} profileInitials={profileInitials}
      profileName={profileName} sectionLabel="Hospital admin" workspaceAction="Switch hospital" workspaceName={hospitalName} />
    <main className="min-w-0 flex-1 px-[26px] pb-10 pt-[27px] max-md:px-4">
      <header className="flex items-start justify-between gap-5">
        <div>
          <h1 className="text-[22px] font-semibold text-[#211b17]">Audit log</h1>
          <p className="mt-1 text-[12px] text-[#716a65]">Every change at {hospitalName} by admins, and every change to patient information and records</p>
        </div>
        <button className="shrink-0 rounded-[10px] border border-[#e4dfdb] bg-white px-[13px] py-[10px] text-[11px] font-semibold disabled:opacity-50"
          disabled={exporting || !validRange || category !== "All" || Boolean(search.trim())}
          onClick={() => void exportCsv()} type="button">Export CSV</button>
      </header>
      <section aria-label="Filter audit events" className="mt-[14px] flex flex-wrap items-center gap-[6px]">
        <label className="flex h-[34px] w-[278px] max-w-full items-center rounded-[10px] border border-[#e4dfdb] bg-white px-[12px]">
          <span className="sr-only">Search audit log</span>
          <input className="min-w-0 flex-1 bg-transparent text-[12px] outline-none" onChange={(event) => setSearch(event.target.value)} placeholder="User, patient, HN or item" type="search" value={search} />
        </label>
        <div aria-label="Filter by category" className="flex flex-wrap gap-[5px]">
          {CATEGORIES.map((item) => <button aria-pressed={category === item}
            className={`h-[30px] rounded-full border px-[11px] text-[10px] font-semibold ${category === item ? "border-[#211b17] bg-[#211b17] text-white" : "border-[#e4dfdb] bg-white text-[#5e5752]"}`}
            key={item} onClick={() => setCategory(item)} type="button">{item}</button>)}
        </div>
        <label className="ml-auto"><span className="sr-only">Date range</span>
          <select className="h-[30px] rounded-[9px] border border-[#e4dfdb] bg-white px-[10px] text-[10px] font-semibold"
            value={range} onChange={(event) => setRange(event.target.value)}>
            <option>Last 7 days</option><option>Last 30 days</option><option>Last 90 days</option><option>Custom range</option>
          </select>
        </label>
        {range === "Custom range" && <>
          <label className="text-xs">From <input aria-label="From date" className="rounded border p-1" type="date" value={customFrom} onChange={(event) => setCustomFrom(event.target.value)} /></label>
          <label className="text-xs">To <input aria-label="To date" className="rounded border p-1" type="date" value={customTo} onChange={(event) => setCustomTo(event.target.value)} /></label>
        </>}
      </section>
      {exportError && <p role="alert" className="mt-3 text-sm text-red-700">{exportError}</p>}
      {error && <div role="alert" className="mt-3 text-sm text-red-700">{error} <button className="underline" disabled={loading} onClick={() => void load()} type="button">Retry</button></div>}
      {loading && <p role="status" className="mt-4 text-sm">Loading audit log...</p>}
      {!loading && !error && visible.length === 0 && <p className="mt-4 text-sm text-[#716a65]">No entries for these filters</p>}
      {visible.length > 0 && <div className="mt-[13px] overflow-x-auto rounded-[13px] border border-[#e5dfdb] bg-white">
        <table className="w-full min-w-[900px] table-fixed border-collapse text-left">
          <thead><tr className="h-[35px] border-b border-[#e5dfdb] text-[9px] font-semibold uppercase tracking-[0.08em] text-[#756d67]">
            {["When", "User", "Action", "Item", "Change"].map((heading) => <th className="px-[13px]" key={heading} scope="col">{heading}</th>)}
          </tr></thead>
          <tbody>{visible.map((entry) => {
            const action = actionDisplay(entry.action, entry.itemType);
            const change = changeSummary(entry.changes);
            const item = itemText(entry, hospitalName);
            return <tr className="border-b border-[#e5dfdb] last:border-b-0" key={entry.id}>
              <td className="px-[13px] py-[9px] text-[10px] text-[#827a74]">{formatWhen(entry.occurredAt)}</td>
              <td className="px-[13px] py-[9px] text-[10px]"><p className="truncate font-semibold" title={entry.userId ?? undefined}>{entry.userId ? `User · ${entry.userId}` : "-"}</p>{entry.userId && <p className="mt-[2px] text-[#827a74]">{roleLabel(entry.role)}</p>}</td>
              <td className="px-[13px] py-[9px]"><span className={`inline-block rounded-full px-[8px] py-[3px] text-[9px] font-semibold ${action.kind}`}>{action.label}</span></td>
              <td className="truncate px-[13px] py-[9px] text-[10px]" title={item}>{item}</td>
              <td className="truncate px-[13px] py-[9px] text-[10px] text-[#756d67]" title={change}>{change}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
      {cursor && <button className="mt-4 rounded-lg border border-[#e5dfdb] px-4 py-2 text-sm disabled:opacity-50" disabled={loading} onClick={() => void load(cursor)} type="button">Load more</button>}
    </main>
  </div>;
}
