"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { HospitalAdminShell } from "@/components/layouts/hospital-admin-shell";
import { EmptyState, Notice, PageHeader, SearchField, TableSkeleton, ui } from "@/components/admin-ui";
import { ApiClientError } from "@/lib/api-client";
import { bangkokDay, exportAuditLogs, HOSPITAL_AUDIT_PAGE_SIZE, listAuditLogs, type AuditEntry } from "../api/hospital-audit";
import { actionDisplay, CATEGORIES, isChangeEvent, matchesCategory, type AuditCategory } from "../format-audit";
import { actionLabel, describeActor, describeDetails, describeTarget } from "../hospital-audit-describe";
import { formatAuditTime } from "../system-audit-describe";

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

/** Badge text and colour; change events keep the hospital wording (e.g. "Edited" for notes). */
function actionBadge(entry: AuditEntry): { label: string; kind: string } {
  if (isChangeEvent(entry)) return actionDisplay(entry.action, entry.itemType);
  if (entry.action === "LOGIN_FAILED") return { label: actionLabel(entry.action), kind: "bg-[#ffe8e6] text-[#c4342b]" };
  return { label: actionLabel(entry.action), kind: "bg-[#f1ede9] text-[#625b56]" };
}

const pagerButton = "h-[34px] rounded-[9px] border border-[#e4dfdb] bg-white px-[14px] text-[10px] font-semibold text-[#211b17] transition hover:bg-[#f7f4f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] disabled:cursor-not-allowed disabled:opacity-50";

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
  const [items, setItems] = useState<AuditEntry[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [pageCursors, setPageCursors] = useState<(string | null)[]>([null]);
  const [pageIndex, setPageIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [retryKey, setRetryKey] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const requestId = useRef(0);

  const fromDay = range === "Custom range" ? customFrom : daysBefore(today, Number(range.split(" ")[1]) - 1);
  const toDay = range === "Custom range" ? customTo : today;
  const validRange = Boolean(fromDay && toDay && fromDay <= toDay);
  const from = `${fromDay}T00:00:00+07:00`;
  const to = `${toDay}T23:59:59.999+07:00`;

  const errorMessage = useCallback((err: unknown) => {
    if (err instanceof ApiClientError) {
      if (err.status === 401 || err.status === 403) {
        requestId.current++;
        setLoading(false);
        setItems([]);
        setNextCursor(null);
      }
      if (err.status === 401) {
        router.replace("/hospital-admin");
        return "Your session has expired. Redirecting to login.";
      }
      if (err.status === 403) return "You do not have permission to view this audit log.";
      return err.message;
    }
    return "An unexpected error occurred. Please try again.";
  }, [router]);

  // A new date range starts again from the first page.
  function resetPages() {
    setPageCursors([null]);
    setPageIndex(0);
  }

  useEffect(() => {
    const id = ++requestId.current;
    setItems([]);
    setNextCursor(null);
    if (!validRange) {
      setLoading(false);
      setError("Enter a valid date range.");
      return;
    }
    setLoading(true);
    setError(null);
    const cursor = pageCursors[pageIndex];
    listAuditLogs({ from, to, limit: HOSPITAL_AUDIT_PAGE_SIZE, ...(cursor ? { cursor } : {}) })
      .then((result) => {
        if (requestId.current !== id) return;
        setItems(result.items);
        setNextCursor(result.nextCursor);
      })
      .catch((err: unknown) => {
        if (requestId.current === id) setError(errorMessage(err));
      })
      .finally(() => {
        if (requestId.current === id) setLoading(false);
      });
    return () => { requestId.current++; };
  }, [from, to, validRange, pageCursors, pageIndex, retryKey, errorMessage]);

  function goToNextPage() {
    if (!nextCursor || loading) return;
    setPageCursors((current) => [...current.slice(0, pageIndex + 1), nextCursor]);
    setPageIndex((current) => current + 1);
  }

  function goToPreviousPage() {
    if (pageIndex === 0 || loading) return;
    setPageIndex((current) => current - 1);
  }

  const rows = useMemo(() => items.map((entry) => ({
    entry,
    time: formatAuditTime(entry.occurredAt),
    actor: describeActor(entry),
    action: actionBadge(entry),
    target: describeTarget(entry, hospitalName),
    details: describeDetails(entry, hospitalName),
  })), [items, hospitalName]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => matchesCategory(row.entry, category) &&
      (!term || [row.time, row.actor.name, row.actor.context, row.action.label, row.target, row.details]
        .join(" ").toLowerCase().includes(term)));
  }, [rows, category, search]);

  const exportBlocked = category !== "All" || Boolean(search.trim());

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

  return <HospitalAdminShell>
    <PageHeader
      title="Audit log"
      subtitle={`Changes and access at ${hospitalName}, including patient information and records`}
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
          <input aria-label="From date" className={`${ui.filterSelect} cursor-text font-normal`} max={customTo || undefined} type="date" value={customFrom} onChange={(event) => { setCustomFrom(event.target.value); resetPages(); }} />
          <span aria-hidden="true" className="text-[11px] text-[#827a74]">to</span>
          <input aria-label="To date" className={`${ui.filterSelect} cursor-text font-normal`} min={customFrom || undefined} type="date" value={customTo} onChange={(event) => { setCustomTo(event.target.value); resetPages(); }} />
        </>}
        <label><span className="sr-only">Date range</span>
          <select className={ui.filterSelect} disabled={loading && range !== "Custom range"} value={range} onChange={(event) => { setRange(event.target.value); resetPages(); }}>
            <option>Last 7 days</option><option>Last 30 days</option><option>Last 90 days</option><option>Custom range</option>
          </select>
        </label>
      </div>
    </section>
    <p className={ui.footnote}>
      Showing up to {HOSPITAL_AUDIT_PAGE_SIZE} events per page. Search and category filters apply to this page;
      {exportBlocked ? " clear them to export CSV, which includes every event in the selected date range." : " CSV export includes every event in the selected date range."}
    </p>
    {exportError && <Notice role="alert" tone="error">{exportError}</Notice>}
    {error && <Notice action={<button className={ui.linkButton} disabled={loading} onClick={() => setRetryKey((key) => key + 1)} type="button">Retry</button>} role="alert" tone="error">{error}</Notice>}
    {loading && <TableSkeleton label="Loading audit log..." />}
    {!loading && !error && visible.length === 0 && <div className="mt-[14px]"><EmptyState>No entries for these filters</EmptyState></div>}
    {!loading && visible.length > 0 && <div className={`${ui.tableWrap} mt-[13px]`}>
      <table className={`${ui.table} min-w-[900px]`}>
        <thead><tr className={ui.headRow}>
          {[["Time", "w-[13%]"], ["User", "w-[18%]"], ["Action", "w-[13%]"], ["Target", "w-[22%]"], ["Details", "w-[34%]"]].map(([heading, width]) => <th className={`${ui.th} ${width}`} key={heading} scope="col">{heading}</th>)}
        </tr></thead>
        <tbody>{visible.map(({ entry, time, actor, action, target, details }) => <tr className={ui.row} key={entry.id}>
          <td className="whitespace-nowrap px-[13px] py-[9px] align-top text-[10px] text-[#827a74]">{time}</td>
          <td className="px-[13px] py-[9px] align-top">
            <p className="text-[10px] font-semibold leading-[1.3] text-[#211b17]">{actor.name}</p>
            <p className="mt-[2px] text-[9px] leading-[1.3] text-[#827a74]">{actor.context}</p>
          </td>
          <td className="px-[13px] py-[9px] align-top"><span className={`inline-block whitespace-nowrap rounded-full px-[8px] py-[3px] text-[9px] font-semibold ${action.kind}`}>{action.label}</span></td>
          <td className="break-words px-[13px] py-[9px] align-top text-[10px] leading-[1.35] text-[#211b17]">{target}</td>
          <td className="break-words px-[13px] py-[9px] align-top text-[10px] leading-[1.4] text-[#4f4843]">{details}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    <nav aria-label="Audit log pagination" className="mt-[12px] flex items-center justify-end gap-[10px]">
      <button className={pagerButton} disabled={loading || pageIndex === 0} onClick={goToPreviousPage} type="button">Previous</button>
      <span aria-live="polite" className="text-[10px] text-[#756d67]">Page {pageIndex + 1}</span>
      <button className={pagerButton} disabled={loading || !nextCursor} onClick={goToNextPage} type="button">Next</button>
    </nav>
  </HospitalAdminShell>;
}
