"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { bangkokDateTime, HospitalAdminShell } from "@/components/layouts/hospital-admin-shell";
import { EmptyState, LoadMore, Notice, PageHeader, SearchField, TableSkeleton, ui } from "@/components/admin-ui";
import { listHospitalPatients, type HospitalPatient } from "@/features/patients/api/hospital-patients";
import { getPhotoExport, startPhotoExport, type ExportArea, type ExportMode, type ExportVersion, type PhotoExport } from "@/features/photo-exports/api/photo-exports";
import { ApiClientError } from "@/lib/api-client";

const MAX_PATIENTS = 100;
const POLL_MS = 1500;
const AREAS: { value: ExportArea; label: string }[] = [
  { value: "left_hand", label: "Left hand" }, { value: "right_hand", label: "Right hand" },
  { value: "left_foot", label: "Left foot" }, { value: "right_foot", label: "Right foot" },
];
const DIGITS = [1, 2, 3, 4, 5];
const MODES: { value: ExportMode; label: string }[] = [
  { value: "clinical", label: "Clinical" }, { value: "dermoscope", label: "Dermoscope" },
];

/** YYYY-MM-DD in Asia/Bangkok (BR-16). */
function bangkokDay(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export default function PhotoExportPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [patients, setPatients] = useState<HospitalPatient[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [selected, setSelected] = useState<HospitalPatient[]>([]);
  const [from, setFrom] = useState(() => bangkokDay(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)));
  const [to, setTo] = useState(() => bangkokDay(new Date()));
  const [areas, setAreas] = useState<ExportArea[]>([]);
  const [digits, setDigits] = useState<number[]>([]);
  const [modes, setModes] = useState<ExportMode[]>([]);
  const [version, setVersion] = useState<ExportVersion>("original");
  const [job, setJob] = useState<PhotoExport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const errorMessage = useCallback((caught: unknown) => {
    if (caught instanceof ApiClientError) {
      if (caught.status === 401) { router.replace("/hospital-admin"); return "Your session has expired. Redirecting to login."; }
      if (caught.status === 403) return "You do not have permission to export photos.";
      if (caught.status === 404 && caught.message === "Patient not found") return "One of the selected patients is no longer available. Remove it and try again.";
      return caught.message;
    }
    return "An unexpected error occurred. Please try again.";
  }, [router]);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const load = useCallback(async (next?: string) => {
    const id = ++requestId.current;
    setLoading(true); setListError(null);
    try {
      const result = await listHospitalPatients({ search, sort: "name", cursor: next, limit: 20 });
      if (id !== requestId.current) return;
      setPatients((previous) => next ? [...previous, ...result.items] : result.items);
      setCursor(result.nextCursor);
    } catch (caught) {
      if (id === requestId.current) setListError(errorMessage(caught));
    } finally { if (id === requestId.current) setLoading(false); }
  }, [search, errorMessage]);
  useEffect(() => { void load(); return () => { requestId.current++; }; }, [load]);

  // Poll while the ZIP is being built.
  const jobId = job?.status === "pending" ? job.id : null;
  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;
    const timer = setInterval(() => {
      getPhotoExport(jobId)
        .then((next) => { if (!cancelled) setJob(next); })
        .catch((caught: unknown) => { if (!cancelled) { setError(errorMessage(caught)); setJob(null); } });
    }, POLL_MS);
    return () => { cancelled = true; clearInterval(timer); };
  }, [jobId, errorMessage]);

  const selectedIds = new Set(selected.map(({ id }) => id));
  function togglePatient(patient: HospitalPatient) {
    setSelected((previous) => previous.some(({ id }) => id === patient.id)
      ? previous.filter(({ id }) => id !== patient.id)
      : previous.length >= MAX_PATIENTS ? previous : [...previous, patient]);
  }

  const dateError = !from || !to ? "Choose both dates." : from > to ? "The start date must be on or before the end date." : null;
  const pending = job?.status === "pending";
  const canExport = selected.length > 0 && !dateError && !busy && !pending;

  async function submit() {
    if (!canExport) return;
    setBusy(true); setError(null); setJob(null);
    try {
      setJob(await startPhotoExport({
        patientIds: selected.map(({ id }) => id), from, to, version,
        ...(areas.length ? { areas } : {}),
        ...(digits.length ? { digits } : {}),
        ...(modes.length ? { modes } : {}),
      }));
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(false); }
  }

  async function download() {
    if (!job) return;
    setBusy(true); setError(null);
    try {
      // Links expire after a few minutes: always ask for a fresh one.
      const fresh = await getPhotoExport(job.id);
      setJob(fresh);
      if (fresh.downloadUrl) window.location.assign(fresh.downloadUrl);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(false); }
  }

  const chipGroup = <T,>(label: string, options: { value: T; label: string }[], value: T[], onChange: (next: T[]) => void) =>
    <fieldset className="mt-[14px]">
      <legend className={ui.label}>{label}</legend>
      <div className="flex flex-wrap gap-[6px]">
        <button aria-pressed={value.length === 0} className={ui.chip(value.length === 0)} onClick={() => onChange([])} type="button">All</button>
        {options.map((option) =>
        <button aria-pressed={value.includes(option.value)} className={ui.chip(value.includes(option.value))} key={String(option.value)} onClick={() => onChange(toggle(value, option.value))} type="button">{option.label}</button>)}
      </div>
    </fieldset>;

  return <HospitalAdminShell>
    <PageHeader title="Photo export" subtitle="Download patients' photos as a ZIP, renamed and grouped by patient and visit. Only this hospital's patients are listed." />

    <div className="mt-[16px] grid gap-[14px] lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <section aria-labelledby="export-patients" className={`${ui.card} p-[16px]`}>
        <h2 className={ui.cardTitle} id="export-patients">1. Patients</h2>
        <p className={ui.cardSubtitle}>Select up to {MAX_PATIENTS} patients.</p>
        <div className="mt-[12px]"><SearchField label="Search patients by name or HN" onChange={setQuery} placeholder="Patient name or HN" value={query} width="w-full" /></div>
        {listError && <Notice action={<button className={ui.linkButton} onClick={() => void load()} type="button">Retry</button>} role="alert" tone="error">{listError}</Notice>}
        {loading && patients.length === 0 && <TableSkeleton label="Loading patients" />}
        {!loading && !listError && patients.length === 0 && <div className="mt-[12px]"><EmptyState>No patients match your search.</EmptyState></div>}
        {patients.length > 0 && <ul className="mt-[12px] max-h-[360px] divide-y divide-[#efeae6] overflow-y-auto rounded-[10px] border border-[#e5dfdb]">
          {patients.map((patient) => <li key={patient.id}>
            <label className="flex cursor-pointer items-center gap-[10px] px-[12px] py-[9px] text-[11px] hover:bg-[#fdfcfa]">
              <input checked={selectedIds.has(patient.id)} className="size-[14px] accent-[#c75100]" disabled={!selectedIds.has(patient.id) && selected.length >= MAX_PATIENTS} onChange={() => togglePatient(patient)} type="checkbox" />
              <span className="font-mono text-[10.5px] text-[#625b56]">{patient.patientHn}</span>
              <span className="font-semibold text-[#211b17]">{patient.name}</span>
            </label>
          </li>)}
        </ul>}
        {cursor && <LoadMore disabled={loading} onClick={() => void load(cursor)} />}
        <div className="mt-[14px]">
          <p className={ui.label}>Selected ({selected.length})</p>
          {selected.length === 0 ? <p className="text-[11px] text-[#827a74]">No patients selected yet.</p>
            : <ul aria-label="Selected patients" className="flex flex-wrap gap-[6px]">{selected.map((patient) =>
              <li className="flex items-center gap-[6px] rounded-full border border-[#e4dfdb] bg-[#f7f4f1] py-[3px] pl-[10px] pr-[4px] text-[10px] font-semibold text-[#38322e]" key={patient.id}>
                {patient.patientHn} · {patient.name}
                <button aria-label={`Remove ${patient.name}`} className="flex size-[18px] items-center justify-center rounded-full text-[#827a74] hover:bg-[#ebe5e0]" onClick={() => togglePatient(patient)} type="button">×</button>
              </li>)}
              <li><button className={`${ui.linkButton} text-[10px]`} onClick={() => setSelected([])} type="button">Clear all</button></li>
            </ul>}
        </div>
      </section>

      <section aria-labelledby="export-options" className={`${ui.card} p-[16px]`}>
        <h2 className={ui.cardTitle} id="export-options">2. Period and filters</h2>
        <p className={ui.cardSubtitle}>Dates are in Bangkok time and include both days.</p>
        <div className="mt-[12px] grid grid-cols-2 gap-[10px]">
          <div><label className={ui.label} htmlFor="export-from">From</label><input aria-invalid={Boolean(dateError)} className={ui.input} id="export-from" max={to || undefined} onChange={(event) => setFrom(event.target.value)} type="date" value={from} /></div>
          <div><label className={ui.label} htmlFor="export-to">To</label><input aria-invalid={Boolean(dateError)} className={ui.input} id="export-to" min={from || undefined} onChange={(event) => setTo(event.target.value)} type="date" value={to} /></div>
        </div>
        {dateError && <p className="mt-[6px] text-[10px] text-[#b3382b]">{dateError}</p>}
        {chipGroup("Area", AREAS, areas, setAreas)}
        {chipGroup("Digit", DIGITS.map((digit) => ({ value: digit, label: `D${digit}` })), digits, setDigits)}
        {chipGroup("Mode", MODES, modes, setModes)}
        <fieldset className="mt-[14px]">
          <legend className={ui.label}>Version</legend>
          <div className="flex flex-wrap gap-[14px] text-[11px] text-[#38322e]">
            <label className="flex items-center gap-[6px]"><input checked={version === "original"} className="accent-[#c75100]" name="export-version" onChange={() => setVersion("original")} type="radio" />Original</label>
            <label className="flex items-center gap-[6px]"><input checked={version === "edited"} className="accent-[#c75100]" name="export-version" onChange={() => setVersion("edited")} type="radio" />Edited (cropped/rotated)</label>
          </div>
        </fieldset>
        <div className="mt-[18px] rounded-[10px] bg-[#f7f4f1] px-[12px] py-[10px] font-mono text-[10px] leading-[1.6] text-[#625b56]">
          Naillog_export_YYYY-MM-DD/<br />
          &nbsp;&nbsp;HN_LastName_FirstName/<br />
          &nbsp;&nbsp;&nbsp;&nbsp;YYYY-MM-DD_HHmm/<br />
          &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;HN_YYYY-MM-DD_RH-D1_DERM_001.jpg
        </div>
        <button className={`${ui.primaryButton} mt-[16px] w-full`} disabled={!canExport} onClick={() => void submit()} type="button">
          {busy && !job ? "Starting export…" : selected.length ? `Export photos of ${selected.length} ${selected.length === 1 ? "patient" : "patients"}` : "Export photos"}
        </button>
      </section>
    </div>

    {error && <Notice role="alert" tone="error">{error}</Notice>}
    {job && <section aria-live="polite" className={`${ui.card} mt-[14px] flex flex-wrap items-center justify-between gap-3 p-[16px]`}>
      <div className="min-w-0">
        <p className={ui.cardTitle}>{job.fileName}</p>
        <p className={ui.cardSubtitle}>
          {job.status === "pending" && `Preparing ${job.photoCount ?? ""} photos from ${job.patientCount ?? ""} patients…`}
          {job.status === "ready" && `Ready${job.photoCount !== null ? `: ${job.photoCount} photos from ${job.patientCount} patients` : ""}.${job.expiresAt ? ` Available until ${bangkokDateTime.format(new Date(job.expiresAt))}.` : ""}`}
          {job.status === "failed" && "The export failed. Please try again."}
        </p>
      </div>
      {job.status === "ready" && <button className={ui.primaryButton} disabled={busy} onClick={() => void download()} type="button">Download ZIP</button>}
      {job.status === "failed" && <button className={ui.secondaryButton} disabled={!canExport} onClick={() => void submit()} type="button">Try again</button>}
    </section>}
    <p className={ui.footnote}>Every export is recorded in the audit log with the exported photos. The ZIP is deleted automatically after a few days.</p>
  </HospitalAdminShell>;
}
