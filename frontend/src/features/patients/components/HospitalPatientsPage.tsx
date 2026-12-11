"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { bangkokDateTime, HospitalAdminShell } from "@/components/layouts/hospital-admin-shell";
import { Badge, EmptyState, LoadMore, Modal, modalText, modalTitle, Notice, PageHeader, SearchField, TableSkeleton, ToggleField, ui, type BadgeTone } from "@/components/admin-ui";
import { deletePatient, getPatientCounts, listHospitalPatients, restorePatient, type HospitalPatient, type PatientSort } from "@/features/patients/api/hospital-patients";
import { ApiClientError } from "@/lib/api-client";

const CONSENT_TONES: Record<HospitalPatient["consentStatus"], BadgeTone> = {
  valid: "green", pending: "amber", withdrawn: "red", superseded: "neutral",
};

function PatientPhoto({ url, name }: { url: string; name: string }) {
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), 4 * 60 * 1000);
    return () => clearTimeout(timer);
  }, []);
  return expired ? null : <img alt={`${name} profile photo`} className="size-[30px] shrink-0 rounded-full object-cover" src={url} referrerPolicy="no-referrer" />;
}

export default function HospitalPatientsPage() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<PatientSort>("lastVisit");
  const [showDeleted, setShowDeleted] = useState(false);
  const [items, setItems] = useState<HospitalPatient[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<{ patient: HospitalPatient; logCount: number; photoCount: number } | null>(null);
  const [reason, setReason] = useState("");
  const requestId = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);
  const errorMessage = useCallback((error: unknown) => {
    if (error instanceof ApiClientError) {
      if (error.status === 401 || error.status === 403) { setItems([]); setCursor(null); setDeleting(null); }
      if (error.status === 401) { router.replace("/hospital-admin"); return "Your session has expired. Redirecting to login."; }
      if (error.status === 403) return "You do not have permission to manage patients.";
      return error.message;
    }
    return "An unexpected error occurred. Please try again.";
  }, [router]);
  const load = useCallback(async (next?: string) => {
    const id = ++requestId.current;
    setLoading(true); setListError(null);
    try {
      const result = await listHospitalPatients({ search, sort, includeDeleted: showDeleted, cursor: next });
      if (id !== requestId.current) return;
      setItems((previous) => next ? [...previous, ...result.items] : result.items);
      setCursor(result.nextCursor);
    } catch (error) {
      if (id === requestId.current) setListError(errorMessage(error));
    } finally { if (id === requestId.current) setLoading(false); }
  }, [search, sort, showDeleted, errorMessage]);
  useEffect(() => { void load(); return () => { requestId.current++; }; }, [load]);

  async function prepareDelete(patient: HospitalPatient) {
    setBusy(true); setActionError(null); setSuccess(null);
    try {
      const counts = await getPatientCounts(patient.id);
      setReason(""); setDeleting({ patient, ...counts });
    } catch (error) { setActionError(errorMessage(error)); }
    finally { setBusy(false); }
  }
  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true); setActionError(null);
    try {
      await deletePatient(deleting.patient.id, reason);
      setDeleting(null); setSuccess("Patient deleted successfully."); await load();
    } catch (error) { setActionError(errorMessage(error)); }
    finally { setBusy(false); }
  }
  async function restore(patient: HospitalPatient) {
    if (!window.confirm(`Restore ${patient.name}? This only works if the patient is deleted.`)) return;
    setBusy(true); setActionError(null); setSuccess(null);
    try {
      await restorePatient(patient.id);
      setSuccess("Patient restored successfully."); await load();
    } catch (error) { setActionError(errorMessage(error)); }
    finally { setBusy(false); }
  }
  return <HospitalAdminShell>
    <PageHeader title="Patients &amp; records" subtitle="Records are not shared with other hospitals." />
    <section aria-label="Filter patients" className="mt-[16px] flex flex-wrap items-center gap-[10px]">
      <SearchField label="Search by name or HN" onChange={setQuery} placeholder="Patient name or HN" value={query} />
      <label className={ui.filterLabel}>Sort <select className={ui.filterSelect} value={sort} onChange={(event) => setSort(event.target.value as PatientSort)}><option value="lastVisit">Last visit</option><option value="name">Name</option><option value="createdAt">Created at</option></select></label>
      <ToggleField checked={showDeleted} label="Show deleted" onChange={setShowDeleted} />
    </section>
    {showDeleted && <Notice tone="info">The list includes active and deleted patients, but the server does not identify which are deleted. Restore only works for deleted patients.</Notice>}
    {success && <Notice role="status" tone="success">{success}</Notice>}
    {actionError && !deleting && <Notice role="alert" tone="error">{actionError}</Notice>}
    {listError && <Notice action={<button className={ui.linkButton} onClick={() => void load()} type="button">Retry</button>} role="alert" tone="error">{listError}</Notice>}
    {loading && items.length === 0 && <TableSkeleton label="Loading patients" />}
    {!loading && !listError && items.length === 0 && <div className="mt-[14px]"><EmptyState>No patients match your filters.</EmptyState></div>}
    {items.length > 0 && <div className={`${ui.tableWrap} mt-[14px]`}><table className={`${ui.table} min-w-[760px]`}>
      <thead><tr className={ui.headRow}>{["HN", "Patient", "Last visit", "Consent", "Actions"].map((heading) => <th className={`${ui.th} ${heading === "Actions" ? "text-right" : ""}`} key={heading} scope="col">{heading}</th>)}</tr></thead>
      <tbody>{items.map((patient) => <tr className={ui.row} key={patient.id}>
        <td className={`${ui.td} whitespace-nowrap font-mono text-[10.5px] text-[#625b56]`}>{patient.patientHn}</td>
        <td className={ui.td}><div className="flex items-center gap-[10px]">
          {patient.photoUrl ? <PatientPhoto key={patient.photoUrl} url={patient.photoUrl} name={patient.name} />
            : <span aria-hidden="true" className="flex size-[30px] shrink-0 items-center justify-center rounded-full bg-[#f1ede9] text-[10px] font-semibold text-[#625b56]">{patient.name.charAt(0).toUpperCase()}</span>}
          <span className="font-semibold">{patient.name}</span>
        </div></td>
        <td className={`${ui.tdMuted} whitespace-nowrap`}>{patient.lastVisit ? bangkokDateTime.format(new Date(patient.lastVisit)) : "—"}</td>
        <td className={ui.td}><Badge tone={CONSENT_TONES[patient.consentStatus] ?? "neutral"}>{patient.consentStatus}</Badge></td>
        <td className={`${ui.td} whitespace-nowrap text-right`}><div className="flex justify-end gap-[5px]">
          {showDeleted && <button className={ui.rowButton} disabled={loading || busy} onClick={() => void restore(patient)} type="button">Restore</button>}
          <button className={ui.rowDangerButton} disabled={loading || busy} onClick={() => void prepareDelete(patient)} type="button">Delete</button>
        </div></td>
      </tr>)}</tbody>
    </table></div>}
    {cursor && <LoadMore disabled={loading || busy} onClick={() => void load(cursor)} />}
    <p className={ui.footnote}>Only hospital admins can soft delete and restore patients. Every change is recorded in the audit log.</p>
    {deleting && <Modal busy={busy} labelledBy="delete-title" onClose={() => setDeleting(null)} width="w-[460px]">
      <div className="flex items-start gap-[13px]">
        <span aria-hidden="true" className="flex size-[38px] shrink-0 items-center justify-center rounded-full bg-[#fff0ed] text-[19px] font-semibold text-[#c84d3d]">!</span>
        <div className="min-w-0 pt-[2px]">
          <h2 className={modalTitle} id="delete-title">Delete {deleting.patient.name}?</h2>
          <p className={modalText}>This patient has {deleting.logCount} logs and {deleting.photoCount} photos. The patient will be soft deleted and can be restored later.</p>
        </div>
      </div>
      <label className={`${ui.label} mt-[18px]`} htmlFor="delete-reason">Reason (optional)</label>
      <textarea className={`${ui.textarea} h-[80px] resize-none`} id="delete-reason" maxLength={500} placeholder="For example: duplicate record" value={reason} onChange={(event) => setReason(event.target.value)} />
      {actionError && <Notice role="alert" tone="error">{actionError}</Notice>}
      <div className="mt-[22px] flex justify-end gap-[8px]">
        <button className={ui.secondaryButton} disabled={busy} onClick={() => setDeleting(null)} type="button">Cancel</button>
        <button className={ui.dangerButton} disabled={busy} onClick={() => void confirmDelete()} type="button">Confirm delete</button>
      </div>
    </Modal>}
  </HospitalAdminShell>;
}
