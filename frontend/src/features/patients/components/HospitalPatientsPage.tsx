"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { bangkokDateTime, HospitalAdminShell, ListSkeleton } from "@/components/layouts/hospital-admin-shell";
import { deletePatient, getPatientCounts, listHospitalPatients, restorePatient, type HospitalPatient, type PatientSort } from "@/features/patients/api/hospital-patients";
import { ApiClientError } from "@/lib/api-client";

const inputClass = "rounded-lg border border-[#d9d3ce] bg-white px-3 py-2 text-sm";
const buttonClass = "rounded-lg border border-[#d9d3ce] bg-white px-3 py-2 text-sm disabled:opacity-50";

function PatientPhoto({ url, name }: { url: string; name: string }) {
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), 4 * 60 * 1000);
    return () => clearTimeout(timer);
  }, []);
  return expired ? null : <img alt={`${name} profile photo`} className="mr-2 inline-block size-9 rounded-full object-cover" src={url} referrerPolicy="no-referrer" />;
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
  return <HospitalAdminShell activeHref="/hospital-admin/patients">
    <header><h1 className="text-2xl font-semibold">Patients &amp; records</h1><p className="mt-1 text-sm text-[#716a65]">Records are not shared with other hospitals.</p></header>
    <section aria-label="Filter patients" className="mt-5 flex flex-wrap gap-3">
      <label className="text-sm">Search by name or HN <input className={inputClass} type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <label className="text-sm">Sort <select className={inputClass} value={sort} onChange={(event) => setSort(event.target.value as PatientSort)}><option value="lastVisit">Last visit</option><option value="name">Name</option><option value="createdAt">Created at</option></select></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showDeleted} onChange={(event) => setShowDeleted(event.target.checked)} />Show deleted</label>
    </section>
    {showDeleted && <p className="mt-3 text-sm text-[#716a65]">The list includes active and deleted patients, but the server does not identify which are deleted. Restore only works for deleted patients.</p>}
    {success && <p role="status" className="mt-4 text-green-700">{success}</p>}
    {actionError && !deleting && <p role="alert" className="mt-4 text-red-700">{actionError}</p>}
    {listError && <div role="alert" className="mt-4 text-red-700">{listError} <button className="underline" onClick={() => void load()} type="button">Retry</button></div>}
    {loading && <ListSkeleton />}
    {!loading && !listError && items.length === 0 && <p className="mt-5 text-sm">No patients match your filters.</p>}
    {items.length > 0 && <div className="mt-5 overflow-x-auto rounded-xl border bg-white"><table className="w-full text-left text-sm">
      <thead><tr>{["HN", "Patient", "Age", "Last visit", "Logs", "Photos", "Consent", "Actions"].map((heading) => <th className="px-3 py-3" key={heading}>{heading}</th>)}</tr></thead>
      <tbody>{items.map((patient) => <tr key={patient.id} className="border-t">
        <td className="px-3 py-3">{patient.patientHn}</td><td className="px-3 py-3">{patient.photoUrl && <PatientPhoto key={patient.photoUrl} url={patient.photoUrl} name={patient.name} />}{patient.name}</td>
        <td className="px-3 py-3">—</td><td className="px-3 py-3">{patient.lastVisit ? bangkokDateTime.format(new Date(patient.lastVisit)) : "—"}</td><td className="px-3 py-3">—</td><td className="px-3 py-3">—</td>
        <td className="px-3 py-3"><span className="rounded-full bg-[#f1ece8] px-2 py-1 text-xs">{patient.consentStatus}</span></td>
        <td className="whitespace-nowrap px-3 py-3"><button className={buttonClass} disabled={loading || busy} onClick={() => void prepareDelete(patient)} type="button">Delete</button>{showDeleted && <button className={`${buttonClass} ml-2`} disabled={loading || busy} onClick={() => void restore(patient)} type="button">Restore</button>}</td>
      </tr>)}</tbody>
    </table></div>}
    {cursor && <button className={`${buttonClass} mt-4`} disabled={loading || busy} onClick={() => void load(cursor)} type="button">Load more</button>}
    {deleting && <section role="dialog" aria-modal="true" aria-labelledby="delete-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"><div className="w-full max-w-lg rounded-xl bg-white p-6">
      <h2 id="delete-title" className="text-xl font-semibold">Delete {deleting.patient.name}?</h2>
      <p className="mt-3 text-sm">This patient has {deleting.logCount} logs and {deleting.photoCount} photos. The patient will be soft deleted.</p>
      <label className="mt-4 grid gap-2 text-sm">Reason (optional)<textarea className={inputClass} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
      {actionError && <p role="alert" className="mt-3 text-red-700">{actionError}</p>}
      <div className="mt-4 flex gap-2"><button className={buttonClass} disabled={busy} onClick={() => setDeleting(null)} type="button">Cancel</button><button className="rounded-lg bg-red-700 px-3 py-2 text-sm text-white disabled:opacity-50" disabled={busy} onClick={() => void confirmDelete()} type="button">Confirm delete</button></div>
    </div></section>}
  </HospitalAdminShell>;
}
