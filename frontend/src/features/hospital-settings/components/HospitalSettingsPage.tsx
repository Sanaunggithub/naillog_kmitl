"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AdminSidebar, type AdminNavItem } from "@/components/layouts/admin-sidebar";
import { ApiClientError } from "@/lib/api-client";
import {
  createVersion, getHospital, getOutdatedPatients, getVersion, listVersions,
  previewVersion, publishVersion, saveVersion,
  type ConsentVersion, type ConsentVersionListItem, type HospitalSettings, type OutdatedPatient,
} from "../api/hospital-settings";

const NAV_ITEMS: AdminNavItem[] = [
  { label: "Users", href: "/hospital-admin/users", icon: "users" },
  { label: "Invitations", href: "/hospital-admin/invitations", icon: "mail" },
  { label: "Patients", href: "/hospital-admin/patients", icon: "patients" },
  { label: "Hospital settings", href: "/hospital-admin/settings", icon: "settings" },
  { label: "Audit log", href: "/hospital-admin/audit-log", icon: "audit" },
];
const card = "mt-5 rounded-xl border border-[#e5dfdb] bg-white p-5";
const button = "rounded-lg border border-[#e5dfdb] px-3 py-2 text-sm font-semibold disabled:opacity-50";
const primary = "rounded-lg bg-[#c75100] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50";
const formatter = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
const displayDate = (date: string | null) => date ? `${formatter.format(new Date(date))} ICT` : "—";
const languageName = { th: "Thai", en: "English" } as const;
type Language = keyof typeof languageName;

function Statement({ version }: { version: ConsentVersion }) {
  const [language, setLanguage] = useState<Language>("th");
  return <div className="mt-3">
    <div aria-label="Statement language" className="flex gap-2">
      {(["th", "en"] as const).map((lang) => <button key={lang} type="button" aria-pressed={language === lang}
        className={`${button} ${language === lang ? "bg-[#211b17] text-white" : ""}`}
        onClick={() => setLanguage(lang)}>{languageName[lang]}</button>)}
    </div>
    <div lang={language} className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-[#f7f4f1] p-4 text-sm">
      {version.translations[language] || "No text for this language."}
    </div>
  </div>;
}

function Dialog({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <section role="dialog" aria-modal="true" aria-label={title} className="max-h-[90vh] w-full max-w-2xl overflow-auto rounded-xl bg-white p-6">
      <div className="flex items-center justify-between gap-4"><h2 className="text-lg font-semibold">{title}</h2>
        <button type="button" className={button} onClick={onClose}>Close</button></div>
      {children}
    </section>
  </div>;
}

export default function HospitalSettingsPage({ hospitalName, profileName, profileInitials }: {
  hospitalName: string; profileName: string; profileInitials: string;
}) {
  const router = useRouter();
  const [hospital, setHospital] = useState<HospitalSettings | null>(null);
  const [versions, setVersions] = useState<ConsentVersionListItem[]>([]);
  const [outdated, setOutdated] = useState<OutdatedPatient[]>([]);
  const [selected, setSelected] = useState<ConsentVersion | null>(null);
  const [editing, setEditing] = useState<ConsentVersion | null>(null);
  const [text, setText] = useState({ th: "", en: "" });
  const [dialog, setDialog] = useState<"preview" | "publish" | null>(null);
  const [dialogVersion, setDialogVersion] = useState<ConsentVersion | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const dirty = Boolean(editing && (text.th !== (editing.translations.th ?? "") || text.en !== (editing.translations.en ?? "")));
  const published = versions.find((version) => version.status === "published");
  const drafts = versions.filter((version) => version.status === "draft");

  const errorMessage = useCallback((err: unknown) => {
    if (err instanceof ApiClientError) {
      if (err.status === 401 || err.status === 403) {
        setHospital(null); setVersions([]); setOutdated([]); setEditing(null); setSelected(null); setDialog(null); setDialogVersion(null);
      }
      if (err.status === 401) { router.replace("/hospital-admin"); return "Your session has expired. Redirecting to login."; }
      if (err.status === 403) return "You do not have permission to manage hospital settings.";
      if (err.code === "CONSENT_TRANSLATIONS_REQUIRED") return "Both Thai and English statements must be non-empty before publishing.";
      if (err.code === "CONSENT_VERSION_IMMUTABLE") return "This version is no longer a draft and cannot be edited or published. Reload the page.";
      if (err.code === "CONSENT_VERSION_NOT_PUBLISHED") return "This version is no longer published. Reload the page.";
      if (err.status === 400) return `Invalid input: ${err.message}`;
      if (err.status === 404) return "This hospital or consent version is no longer available. Reload the page.";
      return err.message;
    }
    return "An unexpected error occurred. Please try again.";
  }, [router]);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [details, list] = await Promise.all([getHospital(), listVersions()]);
      const current = list.find((item) => item.status === "published");
      const patients = current ? await getOutdatedPatients(current.id) : [];
      setHospital(details); setVersions(list); setOutdated(patients);
      return true;
    } catch (err) {
      setHospital(null); setVersions([]); setOutdated([]); setError(errorMessage(err));
      return false;
    } finally { setLoading(false); }
  }, [errorMessage]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
          link.href === window.location.href) return;
      if (!window.confirm("You have unsaved changes. Leave without saving?")) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);
    return () => { window.removeEventListener("beforeunload", beforeUnload); document.removeEventListener("click", onClick, true); };
  }, [dirty]);

  function leaveEditor() {
    if (dirty && !window.confirm("You have unsaved changes. Leave without saving?")) return false;
    setEditing(null);
    return true;
  }
  function edit(version: ConsentVersion) {
    if (editing?.id === version.id) return;
    if (editing && !leaveEditor()) return;
    setSelected(null); setEditing(version);
    setText({ th: version.translations.th ?? "", en: version.translations.en ?? "" });
    setActionError(null); setSuccess(null);
  }
  async function run(action: () => Promise<void>) {
    setBusy(true); setActionError(null); setSuccess(null);
    try { await action(); } catch (err) { setActionError(errorMessage(err)); } finally { setBusy(false); }
  }
  function create() {
    if (drafts.length > 0) return;
    if (editing && !leaveEditor()) return;
    void run(async () => {
      const result = await createVersion();
      if (await load()) {
        setSelected(null); setEditing(result);
        setText({ th: result.translations.th ?? "", en: result.translations.en ?? "" });
        setSuccess("Draft created successfully.");
      }
    });
  }
  function save() {
    if (!editing) return;
    void run(async () => {
      const result = await saveVersion(editing.id, text);
      setEditing(result); setText({ th: result.translations.th ?? "", en: result.translations.en ?? "" });
      if (await load()) setSuccess("Draft saved successfully.");
    });
  }
  function openVersion(id: string) {
    if (editing && !leaveEditor()) return;
    void run(async () => { setSelected(await getVersion(id)); });
  }
  function preview(version: ConsentVersion) {
    if (dirty) { setActionError("Save your draft before previewing it."); return; }
    void run(async () => { setDialogVersion(await previewVersion(version.id)); setDialog("preview"); });
  }
  function openPublish(version: ConsentVersion) {
    if (dirty) { setActionError("Save your draft before publishing it."); return; }
    setActionError(null); setDialogVersion(version); setConfirmed(false); setDialog("publish");
  }
  function publish() {
    if (!dialogVersion || !confirmed || !dialogVersion.translations.th?.trim() || !dialogVersion.translations.en?.trim()) return;
    void run(async () => {
      await publishVersion(dialogVersion.id, new Date().toISOString());
      setDialog(null); setDialogVersion(null); setEditing(null); setSelected(null);
      if (await load()) setSuccess("Consent statement published successfully.");
    });
  }

  return <div className="flex min-h-screen bg-[#faf8f5] max-md:flex-col">
    <AdminSidebar activeHref="/hospital-admin/settings" footerLinkHref="/doctor" footerLinkLabel="Open Naillog app as Doctor"
      navItems={NAV_ITEMS} profileInitials={profileInitials} profileName={profileName} sectionLabel="Hospital admin"
      workspaceAction="Switch hospital" workspaceName={hospitalName} />
    <main className="min-w-0 flex-1 px-[26px] pb-10 pt-[27px] max-md:px-4">
      <h1 className="text-[22px] font-semibold text-[#211b17]">Hospital settings</h1>
      {hospital?.warningNoPublishedConsent && <p role="alert" className="mt-4 rounded-lg border border-amber-400 bg-amber-50 p-4 text-sm">No consent statement is published. Patients cannot be added at this hospital until you publish one.</p>}
      {success && <p role="status" className="mt-4 text-sm text-green-700">{success}</p>}
      {error && <div role="alert" className="mt-4 text-sm text-red-700">{error} <button type="button" className="underline" onClick={() => void load()}>Retry</button></div>}
      {!dialog && actionError && <p role="alert" className="mt-4 text-sm text-red-700">{actionError}</p>}
      {loading && <div role="status" className="mt-5 space-y-3"><span className="sr-only">Loading hospital settings...</span>
        {[1, 2, 3].map((n) => <div key={n} className="h-24 animate-pulse rounded-xl bg-[#e5dfdb]" />)}</div>}
      {!loading && hospital && <>
        <section className={card}><h2 className="text-lg font-semibold">Hospital details</h2>
          <p className="mt-1 text-sm text-[#716a65]">Maintained by the platform administrator</p>
          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
            <div><dt className="font-semibold">Name</dt><dd>{hospital.name}</dd></div>
            <div><dt className="font-semibold">Address</dt><dd className="whitespace-pre-wrap">{hospital.address || "—"}</dd></div>
            <div><dt className="font-semibold">Phone</dt><dd>{hospital.phone || "—"}</dd></div>
          </dl>
        </section>
        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Consent statement</h2>
            {drafts.length > 0
              ? <button type="button" className={primary} disabled={busy} onClick={() => edit(drafts[0])}>Edit draft</button>
              : <button type="button" className={primary} disabled={busy} onClick={create}>Create new version</button>}</div>
          {published ? <><p className="mt-3 text-sm">Current published version {published.version} · Effective {displayDate(published.effectiveAt)}</p><Statement key={published.id} version={published} /></>
            : <p className="mt-3 text-sm">No published version.</p>}
          {drafts.length > 1 && <p className="mt-3 text-sm text-amber-800">There are multiple drafts. Review the version number before editing or publishing.</p>}
          {dirty && <p id="preview-save-hint" className="mt-3 text-sm text-amber-800">Save the draft to preview it</p>}
          {drafts.map((draft) => <div key={draft.id} className="mt-4 flex flex-wrap items-center gap-2 border-t pt-4">
            <span className="mr-auto text-sm font-semibold">Version {draft.version} · Draft</span>
            <button type="button" className={button} disabled={busy} onClick={() => edit(draft)}>Edit</button>
            <button type="button" className={button} disabled={busy || dirty} aria-describedby={dirty ? "preview-save-hint" : undefined} onClick={() => preview(draft)}>Preview</button>
            <button type="button" className={button} disabled={busy} onClick={() => openPublish(draft)}>Publish</button>
          </div>)}
        </section>
        {editing && <section className={card} aria-label="Edit draft">
          <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">Edit draft · Version {editing.version}</h2>
            <button type="button" className={button} disabled={busy} onClick={leaveEditor}>Close editor</button></div>
          {(["th", "en"] as const).map((lang) => <label key={lang} className="mt-4 block text-sm font-semibold">{languageName[lang]}
            <textarea className="mt-2 block min-h-40 w-full rounded-lg border border-[#e5dfdb] p-3 font-normal" maxLength={20000}
              value={text[lang]} onChange={(event) => setText((previous) => ({ ...previous, [lang]: event.target.value }))} />
            <span className="mt-1 block font-normal text-[#716a65]">{text[lang].length} / 20,000 characters</span>
          </label>)}
          <button type="button" className={`${primary} mt-4`} disabled={busy || !dirty} onClick={save}>Save draft</button>
          {dirty && <p className="mt-2 text-sm text-amber-800">You have unsaved changes.</p>}
        </section>}
        {selected && <section className={card} aria-label="Selected version">
          <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">Version {selected.version} · {selected.status}</h2>
            <button type="button" className={button} onClick={() => setSelected(null)}>Close version</button></div>
          <p className="mt-2 text-sm">Effective {displayDate(selected.effectiveAt)}</p><Statement key={selected.id} version={selected} />
        </section>}
        <section className={card}><h2 className="text-lg font-semibold">Version history</h2>
          <p className="mt-1 text-sm text-[#716a65]">Counts include distinct patients who signed each version, including withdrawn consents.</p>
          {versions.length === 0 ? <p className="mt-3 text-sm">No versions yet</p> : <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm">
            <thead><tr>{["Version", "Status", "Effective date", "Author", "Patients who signed"].map((item) => <th scope="col" className="p-3" key={item}>{item}</th>)}</tr></thead>
            <tbody>{versions.map((version) => <tr key={version.id} className="cursor-pointer border-t border-[#e5dfdb]" onClick={() => { if (!busy) openVersion(version.id); }}>
              <td className="p-3"><button type="button" className="text-[#a94300] underline" disabled={busy} onClick={(event) => { event.stopPropagation(); openVersion(version.id); }}>Version {version.version}</button></td>
              <td className="p-3"><span className="rounded-full bg-[#f7f4f1] px-2 py-1 capitalize">{version.status}</span></td>
              <td className="whitespace-nowrap p-3">{displayDate(version.effectiveAt)}</td><td className="p-3">Not available</td><td className="p-3">{version.signedPatientCount}</td>
            </tr>)}</tbody></table></div>}
        </section>
        <section className={card}><h2 className="text-lg font-semibold">Outdated consents</h2>
          <p className="mt-1 text-sm text-[#716a65]">Active patients whose latest valid consent refers to an earlier published version.</p>
          {!published ? <p className="mt-3 text-sm">Publish a statement to see outdated consents.</p> : outdated.length === 0 ? <p className="mt-3 text-sm">No patients with outdated consents.</p> :
            <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>
              {["Patient", "HN", "Signed version", "Signed date"].map((item) => <th className="p-3" scope="col" key={item}>{item}</th>)}</tr></thead>
              <tbody>{outdated.map((patient) => <tr key={patient.id} className="border-t border-[#e5dfdb]">
                <td className="p-3">{patient.firstName} {patient.lastName}</td><td className="p-3">{patient.patientHn}</td>
                <td className="p-3">{patient.consentVersion}</td><td className="whitespace-nowrap p-3">{displayDate(patient.consentedAt)}</td>
              </tr>)}</tbody></table></div>}
        </section>
      </>}
    </main>
    {dialog && dialogVersion && <Dialog title={dialog === "preview" ? `Preview · Version ${dialogVersion.version}` : `Publish · Version ${dialogVersion.version}`} onClose={() => { if (!busy) { setDialog(null); setActionError(null); } }}>
      {dialog === "preview" ? <Statement version={dialogVersion} /> : <>
        <p className="mt-3 text-sm">Review both saved translations before publishing.</p>
        {(["th", "en"] as const).map((lang) => <div key={lang} className="mt-3"><h3 className="text-sm font-semibold">{languageName[lang]}</h3>
          <div lang={lang} className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap rounded-lg bg-[#f7f4f1] p-3 text-sm">{dialogVersion.translations[lang] || "No text for this language."}</div></div>)}
        {(!dialogVersion.translations.th?.trim() || !dialogVersion.translations.en?.trim()) && <p className="mt-3 text-sm text-red-700">Both Thai and English statements must be non-empty before publishing.</p>}
        <p className="mt-4 text-sm font-semibold">Effective immediately</p>
        <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> A published version cannot be edited.</label>
        <button type="button" className={`${primary} mt-4`} disabled={busy || !confirmed || !dialogVersion.translations.th?.trim() || !dialogVersion.translations.en?.trim()} onClick={publish}>Confirm publish</button>
      </>}
      {actionError && <p role="alert" className="mt-4 text-sm text-red-700">{actionError}</p>}
    </Dialog>}
  </div>;
}
