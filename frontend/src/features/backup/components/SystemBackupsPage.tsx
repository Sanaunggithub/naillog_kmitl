"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AdminSidebar } from "@/components/layouts/admin-sidebar";
import {
  getBackupRetention,
  getBackupRun,
  listBackupRuns,
  startBackup,
  updateBackupRetention,
  type BackupRetentionInput,
  type BackupRetentionPolicies,
  type BackupRun,
  type BackupRunDetail,
} from "@/features/backup/api/system-backups";
import BackupDetailModal from "@/features/backup/components/BackupDetailModal";
import BackupRetentionModal from "@/features/backup/components/BackupRetentionModal";
import { BackupStatusBadge } from "@/features/backup/components/BackupStatusBadge";
import {
  BACKUP_TRIGGER_LABELS,
  BACKUP_TYPE_LABELS,
  formatBackupDate,
  formatBytes,
  formatDuration,
  isBackupActive,
} from "@/features/backup/format";
import { ApiClientError } from "@/lib/api-client";

/** How often the list refreshes while a backup is queued or running. */
export const BACKUP_POLL_INTERVAL_MS = 5000;

const pagerButton = "h-[34px] rounded-[9px] border border-[#e4dfdb] bg-white px-[14px] text-[10px] font-semibold text-[#211b17] transition hover:bg-[#f7f4f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] disabled:cursor-not-allowed disabled:opacity-50";

function BackupIcon() {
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
      <ellipse cx="12" cy="5" rx="8" ry="3" />
      <path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
    </svg>
  );
}


export default function SystemBackupsPage() {
  const router = useRouter();
  // Current page, plus the newest page for the summary cards and polling.
  const [runs, setRuns] = useState<BackupRun[]>([]);
  const [latestRuns, setLatestRuns] = useState<BackupRun[]>([]);
  // pageCursors[i] is the cursor that loads page i (null for the first page).
  const [pageCursors, setPageCursors] = useState<(string | null)[]>([null]);
  const [pageIndex, setPageIndex] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [retention, setRetention] = useState<BackupRetentionPolicies | null>(null);
  const [retentionError, setRetentionError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detail, setDetail] = useState<BackupRunDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [retentionOpen, setRetentionOpen] = useState(false);
  const [retentionSaving, setRetentionSaving] = useState(false);
  const [retentionSaveError, setRetentionSaveError] = useState<string | null>(null);
  const requestId = useRef(0);

  const errorMessage = useCallback((error: unknown): string => {
    if (error instanceof ApiClientError) {
      if (error.status === 401) {
        router.replace("/system-admin");
        return "Your session has expired. Redirecting to login.";
      }
      if (error.status === 403) return "You do not have permission to manage backups.";
      if (error.status === 404) return "This backup run no longer exists.";
      if (error.code === "BACKUP_IN_PROGRESS") return "A backup is already running. Wait for it to finish before starting another.";
      return error.message;
    }
    return "An unexpected error occurred. Please try again.";
  }, [router]);

  const pageCursor = pageCursors[pageIndex] ?? null;

  /** Loads the current page (and the newest page, when on a later one). */
  const refresh = useCallback(async (showLoading = true) => {
    const id = ++requestId.current;
    if (showLoading) setLoading(true);
    try {
      const [page, latest] = await Promise.all([
        listBackupRuns(pageCursor ?? undefined),
        pageCursor ? listBackupRuns() : null,
      ]);
      if (id !== requestId.current) return;
      setListError(null);
      setRuns(page.items);
      setNextCursor(page.nextCursor);
      setLatestRuns((latest ?? page).items);
    } catch (error) {
      if (id === requestId.current) setListError(errorMessage(error));
    } finally {
      if (showLoading && id === requestId.current) setLoading(false);
    }
  }, [errorMessage, pageCursor]);

  function goToNextPage() {
    if (!nextCursor || loading) return;
    setPageCursors((current) => [...current.slice(0, pageIndex + 1), nextCursor]);
    setPageIndex((current) => current + 1);
  }

  function goToPreviousPage() {
    if (pageIndex === 0 || loading) return;
    setPageIndex((current) => current - 1);
  }

  const loadRetention = useCallback(async () => {
    setRetentionError(null);
    try {
      setRetention(await getBackupRetention());
    } catch (error) {
      setRetentionError(errorMessage(error));
    }
  }, [errorMessage]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    void loadRetention();
  }, [loadRetention]);

  const hasActiveRun = runs.some(isBackupActive) || latestRuns.some(isBackupActive);

  // Keep queued/running rows up to date until they finish.
  useEffect(() => {
    if (!hasActiveRun) return;
    const timer = window.setInterval(() => void refresh(false), BACKUP_POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [hasActiveRun, refresh]);

  const lastSuccessful = useMemo(
    () => latestRuns.find((run) => run.status === "completed") ?? null,
    [latestRuns],
  );

  async function start() {
    setStarting(true);
    setActionError(null);
    setSuccess(null);
    try {
      await startBackup();
      setSuccess("Backup started. This page updates automatically while it runs.");
      if (pageIndex === 0) await refresh(false);
      else setPageIndex(0); // show the new run on the first page
    } catch (error) {
      setActionError(errorMessage(error));
      if (error instanceof ApiClientError && error.code === "BACKUP_IN_PROGRESS") {
        await refresh(false);
      }
    } finally {
      setStarting(false);
    }
  }

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      setDetail(await getBackupRun(id));
    } catch (error) {
      setDetailError(errorMessage(error));
    } finally {
      setDetailLoading(false);
    }
  }, [errorMessage]);

  function openDetail(id: string) {
    setDetailId(id);
    setDetail(null);
    void loadDetail(id);
  }

  const closeDetail = useCallback(() => {
    setDetailId(null);
    setDetail(null);
    setDetailError(null);
  }, []);

  const closeRetention = useCallback(() => {
    setRetentionOpen(false);
    setRetentionSaveError(null);
  }, []);

  async function saveRetention(input: BackupRetentionInput) {
    setRetentionSaving(true);
    setRetentionSaveError(null);
    setSuccess(null);
    try {
      setRetention(await updateBackupRetention(input));
      setRetentionOpen(false);
      setSuccess("Retention policy updated.");
    } catch (error) {
      setRetentionSaveError(errorMessage(error));
    } finally {
      setRetentionSaving(false);
    }
  }

  const summaryCards = [
    {
      label: "Last successful backup",
      value: lastSuccessful ? formatBackupDate(lastSuccessful.completedAt ?? lastSuccessful.startedAt) : "None yet",
    },
    {
      label: "Latest backup size",
      value: lastSuccessful ? formatBytes(lastSuccessful.sizeBytes) : "—",
    },
    {
      label: "Latest run",
      value: runs[0] ? <BackupStatusBadge status={runs[0].status} /> : "No runs yet",
    },
  ];

  return (
    <div className="flex min-h-screen bg-[#faf8f5] max-md:flex-col">
      <AdminSidebar />

      <main className="min-w-0 flex-1 px-[26px] pb-10 pt-[27px] max-md:px-4 max-md:pt-5">
        <header className="flex items-start justify-between gap-5">
          <div>
            <h1 className="text-[22px] font-semibold leading-[1.2] tracking-[-0.025em] text-[#211b17]">
              Backups
            </h1>
            <p className="mt-[4px] text-[12px] text-[#716a65]">
              Database and photo storage · times shown in Asia/Bangkok
            </p>
          </div>
          <button
            className="inline-flex h-[38px] shrink-0 items-center gap-[8px] rounded-[11px] bg-[#c75100] px-[16px] text-[11px] font-semibold text-white transition hover:bg-[#ae4700] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c75100] active:bg-[#963d00] disabled:cursor-not-allowed disabled:opacity-50"
            disabled={starting || hasActiveRun}
            onClick={() => void start()}
            title={hasActiveRun ? "A backup is already in progress." : undefined}
            type="button"
          >
            <BackupIcon />
            {starting ? "Starting..." : hasActiveRun ? "Backup in progress" : "Back up now"}
          </button>
        </header>

        {success && <p className="mt-4 text-sm text-green-700" role="status">{success}</p>}
        {actionError && <p className="mt-4 text-sm text-red-700" role="alert">{actionError}</p>}

        <section
          aria-label="Backup summary"
          className="mt-[14px] grid grid-cols-4 gap-[10px] max-lg:grid-cols-2 max-sm:grid-cols-1"
        >
          {summaryCards.map((card) => (
            <article
              className="flex min-h-[70px] flex-col justify-center rounded-[13px] border border-[#e5dfdb] bg-white px-[14px] py-[10px]"
              key={card.label}
            >
              <h2 className="text-[10px] leading-[1.3] text-[#756d67]">{card.label}</h2>
              <div className="mt-[4px] text-[15px] font-semibold leading-[1.2] tracking-[-0.015em] text-[#211b17]">
                {card.value}
              </div>
            </article>
          ))}
          <article className="flex min-h-[70px] items-center justify-between gap-3 rounded-[13px] border border-[#e5dfdb] bg-white px-[14px] py-[10px]">
            <div>
              <h2 className="text-[10px] leading-[1.3] text-[#756d67]">Retention</h2>
              {retention ? (
                <p className="mt-[4px] text-[15px] font-semibold leading-[1.2] tracking-[-0.015em] text-[#211b17]">
                  {retention.daily.keepCount} daily · {retention.monthly.keepCount} monthly
                </p>
              ) : retentionError ? (
                <p className="mt-[4px] text-[11px] text-red-700" role="alert">
                  {retentionError}{" "}
                  <button className="underline" onClick={() => void loadRetention()} type="button">Retry</button>
                </p>
              ) : (
                <p className="mt-[4px] text-[12px] text-[#827a74]">Loading...</p>
              )}
            </div>
            <button
              className="h-[30px] shrink-0 rounded-[8px] border border-[#e4dfdb] bg-white px-[10px] text-[10px] font-semibold text-[#211b17] transition hover:bg-[#f6f3f0] disabled:opacity-50"
              disabled={!retention}
              onClick={() => { setSuccess(null); setRetentionOpen(true); }}
              type="button"
            >
              Edit
            </button>
          </article>
        </section>

        {listError && (
          <div className="mt-4 text-sm text-red-700" role="alert">
            {listError}{" "}
            <button className="underline" disabled={loading} onClick={() => void refresh()} type="button">Retry</button>
          </div>
        )}

        <div className="mt-[14px] overflow-x-auto rounded-[13px] border border-[#e5dfdb] bg-white">
          <table className="w-full min-w-[860px] border-collapse text-left">
            <thead>
              <tr className="h-[35px] border-b border-[#e5dfdb] text-[9px] font-semibold uppercase tracking-[0.08em] text-[#756d67]">
                <th className="w-[19%] px-[13px]">Started</th>
                <th className="w-[13%] px-[13px]">Type</th>
                <th className="w-[17%] px-[13px]">Started by</th>
                <th className="w-[11%] px-[13px]">Duration</th>
                <th className="w-[10%] px-[13px]">Size</th>
                <th className="w-[20%] px-[13px]">Status</th>
                <th className="w-[10%] px-[13px]"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr className="h-[41px] border-b border-[#e5dfdb] last:border-b-0" key={run.id}>
                  <td className="px-[13px] text-[11px] text-[#211b17]">{formatBackupDate(run.startedAt)}</td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">
                    {BACKUP_TYPE_LABELS[run.backupType] ?? run.backupType}
                    <span className="block text-[9px] text-[#827a74]">{BACKUP_TRIGGER_LABELS[run.triggerType] ?? run.triggerType}</span>
                  </td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">{run.startedBy ?? "System"}</td>
                  <td className="px-[13px] text-[11px] text-[#827a74]">{formatDuration(run.durationMs)}</td>
                  <td className="px-[13px] text-[11px] text-[#827a74]">{formatBytes(run.sizeBytes)}</td>
                  <td className="px-[13px] py-[8px]">
                    <BackupStatusBadge status={run.status} />
                    {run.errorSummary && <p className="mt-1 text-[9px] text-red-700">{run.errorSummary}</p>}
                  </td>
                  <td className="px-[13px] text-right">
                    <button
                      aria-label={`View details for backup started ${formatBackupDate(run.startedAt)}`}
                      className="text-[11px] font-semibold text-[#a94300] underline"
                      onClick={() => openDetail(run.id)}
                      type="button"
                    >
                      Details
                    </button>
                  </td>
                </tr>
              ))}
              {loading && runs.length === 0 && (
                <tr>
                  <td className="h-[80px] px-4 text-center text-[12px] text-[#827a74]" colSpan={7} role="status">
                    Loading backups...
                  </td>
                </tr>
              )}
              {!loading && !listError && runs.length === 0 && (
                <tr>
                  <td className="h-[80px] px-4 text-center text-[12px] text-[#827a74]" colSpan={7}>
                    No backups have run yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Stays visible once a later page is known, so it does not flicker while loading. */}
        {(pageIndex > 0 || nextCursor || pageCursors.length > 1) && (
          <nav aria-label="Backup history pagination" className="mt-[12px] flex items-center justify-end gap-[10px]">
            <button className={pagerButton} disabled={loading || pageIndex === 0} onClick={goToPreviousPage} type="button">
              Previous
            </button>
            <span aria-live="polite" className="text-[10px] text-[#756d67]">Page {pageIndex + 1}</span>
            <button className={pagerButton} disabled={loading || !nextCursor} onClick={goToNextPage} type="button">
              Next
            </button>
          </nav>
        )}

        <p className="mt-[11px] text-[9px] text-[#827a74]">
          Restoring from a backup is done by the hosting team on a written
          request from a system admin.
        </p>
      </main>

      {detailId && (
        <BackupDetailModal
          detail={detail}
          error={detailError}
          loading={detailLoading}
          onClose={closeDetail}
          onRetry={() => void loadDetail(detailId)}
        />
      )}
      {retentionOpen && retention && (
        <BackupRetentionModal
          current={retention}
          error={retentionSaveError}
          onClose={closeRetention}
          onSubmit={(input) => void saveRetention(input)}
          submitting={retentionSaving}
        />
      )}
    </div>
  );
}
