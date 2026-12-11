"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { HospitalAdminShell } from "@/components/layouts/hospital-admin-shell";
import { EmptyState, LoadMore, Notice, PageHeader, SearchField, TableSkeleton, ui } from "@/components/admin-ui";
import { ApiClientError } from "@/lib/api-client";
import { bangkokDay, exportAuditLogs, listAuditLogs, type AuditEntry } from "../api/hospital-audit";
import { actionDisplay, CATEGORIES, changeSummary, formatWhen, isChangeEvent, itemText, matchesCategory, roleLabel, type AuditCategory } from "../format-audit";

function ExportIcon() {
  return (
    <svg aria-hidden="true" className="size-[14px]" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" viewBox="0 0 24 24">
      <path d="M12 3v12m0 0 4-4m-4 4-4-4M5 17v3h14v-3" />
    </svg>
  );
}

function daysBefore(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

export default function HospitalAuditLogPage({ hospitalName }: {
  hospitalName: string;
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

  const exportBlocked = category !== "All" || Boolean(search.trim());

  return <HospitalAdminShell>
    <PageHeader
      title="Audit log"
      subtitle={`Every change at ${hospitalName} by admins, and every change to patient information and records`}
      actions={<button className={ui.secondaryButton} disabled={exporting || !validRange || exportBlocked} onClick={() => void exportCsv()} type="button">
        <ExportIcon />{exporting ? "Exporting..." : "Export CSV"}
      </button>}
    />
    <section aria-label="Filter audit events" className="mt-[16px] flex flex-wrap items-center gap-[8px]">
      <SearchField label="Search audit log" onChange={setSearch} placeholder="User, patient, HN or item" value={search} width="w-[278px]" />
      <div aria-label="Filter by category" className="flex flex-wrap gap-[5px]">
        {CATEGORIES.map((item) => <button aria-pressed={category === item} className={ui.chip(category === item)} key={item} onClick={() => setCategory(item)} type="button">{item}</button>)}
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-[8px]">
        {range === "Custom range" && <>
          <input aria-label="From date" className={`${ui.filterSelect} cursor-text font-normal`} max={customTo || undefined} type="date" value={customFrom} onChange={(event) => setCustomFrom(event.target.value)} />
          <span aria-hidden="true" className="text-[11px] text-[#827a74]">to</span>
          <input aria-label="To date" className={`${ui.filterSelect} cursor-text font-normal`} min={customFrom || undefined} type="date" value={customTo} onChange={(event) => setCustomTo(event.target.value)} />
        </>}
        <label><span className="sr-only">Date range</span>
          <select className={ui.filterSelect} value={range} onChange={(event) => setRange(event.target.value)}>
            <option>Last 7 days</option><option>Last 30 days</option><option>Last 90 days</option><option>Custom range</option>
          </select>
        </label>
      </div>
    </section>
    <p className={ui.footnote}>
      Search and category filters apply to loaded events.{exportBlocked ? " Clear them to export CSV; the export includes every event in the date range." : " CSV export includes every event in the selected date range."}
    </p>
    {exportError && <Notice role="alert" tone="error">{exportError}</Notice>}
    {error && <Notice action={<button className={ui.linkButton} disabled={loading} onClick={() => void load()} type="button">Retry</button>} role="alert" tone="error">{error}</Notice>}
    {loading && visible.length === 0 && <TableSkeleton label="Loading audit log..." />}
    {!loading && !error && visible.length === 0 && <div className="mt-[14px]"><EmptyState>No entries for these filters</EmptyState></div>}
    {visible.length > 0 && <div className={`${ui.tableWrap} mt-[13px]`}>
      <table className={`${ui.table} min-w-[900px] table-fixed`}>
        <thead><tr className={ui.headRow}>
          {[["When", "w-[15%]"], ["User", "w-[20%]"], ["Action", "w-[15%]"], ["Item", "w-[20%]"], ["Change", "w-[30%]"]].map(([heading, width]) => <th className={`${ui.th} ${width}`} key={heading} scope="col">{heading}</th>)}
        </tr></thead>
        <tbody>{visible.map((entry) => {
          const action = actionDisplay(entry.action, entry.itemType);
          const change = changeSummary(entry.changes);
          const item = itemText(entry, hospitalName);
          return <tr className={ui.row} key={entry.id}>
            <td className={`${ui.tdMuted} whitespace-nowrap`}>{formatWhen(entry.occurredAt)}</td>
            <td className="px-[13px] py-[10px] text-[10px]"><p className="truncate font-semibold text-[#211b17]" title={entry.userId ?? undefined}>{entry.userId ? `User · ${entry.userId}` : "-"}</p>{entry.userId && <p className="mt-[2px] text-[9px] text-[#827a74]">{roleLabel(entry.role)}</p>}</td>
            <td className="px-[13px] py-[10px]"><span className={`inline-block whitespace-nowrap rounded-full px-[8px] py-[3px] text-[9px] font-semibold ${action.kind}`}>{action.label}</span></td>
            <td className="truncate px-[13px] py-[10px] text-[10px] text-[#211b17]" title={item}>{item}</td>
            <td className="truncate px-[13px] py-[10px] text-[10px] text-[#4f4843]" title={change}>{change}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
    {cursor && <LoadMore disabled={loading} onClick={() => void load(cursor)} />}
  </HospitalAdminShell>;
}
