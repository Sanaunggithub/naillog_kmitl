"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { HospitalAdminShell } from "@/components/layouts/hospital-admin-shell";
import { Badge, Modal, modalTitle, Notice, PageHeader, ui, type BadgeTone } from "@/components/admin-ui";
import { ApiClientError } from "@/lib/api-client";
import {
  createVersion, getHospital, getOutdatedPatients, getVersion, listVersions,
  previewVersion, publishVersion, saveVersion,
  type ConsentVersion, type ConsentVersionListItem, type HospitalSettings, type OutdatedPatient,
} from "../api/hospital-settings";

const card = `${ui.card} mt-[16px] p-[18px]`;
const button = ui.rowButton;
const primary = `${ui.primaryButton} h-[34px] rounded-[10px] px-[14px]`;
const th = `${ui.th} h-[34px]`;
const STATUS_TONES: Record<string, BadgeTone> = { published: "green", draft: "amber", superseded: "neutral" };
const formatter = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" });
const displayDate = (date: string | null) => date ? `${formatter.format(new Date(date))} ICT` : "—";
const languageName = { th: "Thai", en: "English" } as const;
type Language = keyof typeof languageName;

function Statement({ version }: { version: ConsentVersion }) {
  const [language, setLanguage] = useState<Language>("th");
  return <div className="mt-[12px]">
    <div aria-label="Statement language" className="inline-flex rounded-[10px] border border-[#e4dfdb] bg-[#f7f4f1] p-[3px]" role="group">
      {(["th", "en"] as const).map((lang) => <button key={lang} type="button" aria-pressed={language === lang}
        className={`h-[26px] rounded-[7px] px-[12px] text-[10px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c95708] ${language === lang ? "bg-white text-[#211b17] shadow-[0_1px_2px_rgba(33,27,23,0.12)]" : "text-[#756d67] hover:text-[#211b17]"}`}
        onClick={() => setLanguage(lang)}>{languageName[lang]}</button>)}
    </div>
    <div lang={language} className="mt-[10px] max-h-64 overflow-auto whitespace-pre-wrap rounded-[10px] border border-[#efe9e5] bg-[#fdfcfa] p-[14px] text-[12px] leading-[1.65] text-[#38322e]">
      {version.translations[language] || "No text for this language."}
    </div>
  </div>;
}

function Dialog({ title, children, onClose, busy }: { title: string; children: React.ReactNode; onClose: () => void; busy: boolean }) {
  return <Modal busy={busy} label={title} onClose={onClose} width="w-[640px]">
    <h2 className={modalTitle}>{title}</h2>
    {children}
  </Modal>;
}

function SectionHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return <div className="flex flex-wrap items-start justify-between gap-3">
    <div><h2 className={ui.cardTitle}>{title}</h2>{subtitle && <p className={ui.cardSubtitle}>{subtitle}</p>}</div>
    {actions && <div className="flex shrink-0 items-center gap-[6px]">{actions}</div>}
  </div>;
}

export default function HospitalSettingsPage({ hospitalName }: {
  hospitalName: string;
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

  return <>
    <HospitalAdminShell>
      <PageHeader title="Hospital settings" subtitle={`${hospitalName} · Hospital details and the patient consent statement`} />
      {hospital?.warningNoPublishedConsent && <Notice role="alert" tone="warning">No consent statement is published. Patients cannot be added at this hospital until you publish one.</Notice>}
      {success && <Notice role="status" tone="success">{success}</Notice>}
      {error && <Notice action={<button type="button" className={ui.linkButton} onClick={() => void load()}>Retry</button>} role="alert" tone="error">{error}</Notice>}
      {!dialog && actionError && <Notice role="alert" tone="error">{actionError}</Notice>}
      {loading && <div role="status" className="mt-[16px] space-y-[12px]"><span className="sr-only">Loading hospital settings...</span>
        {[1, 2, 3].map((n) => <div key={n} className="h-24 animate-pulse rounded-[13px] bg-[#f1ede9]" />)}</div>}
      {!loading && hospital && <>
        <section className={card}>
          <SectionHeader title="Hospital details" subtitle="Maintained by the platform administrator" />
          <dl className="mt-[14px] grid gap-[14px] sm:grid-cols-3">
            {([["Name", hospital.name], ["Address", hospital.address], ["Phone", hospital.phone]] as const).map(([label, value]) => <div key={label} className="rounded-[10px] bg-[#fdfcfa] px-[12px] py-[10px]">
              <dt className="text-[9px] font-semibold uppercase tracking-[0.08em] text-[#827a74]">{label}</dt>
              <dd className="mt-[4px] whitespace-pre-wrap text-[12px] font-semibold text-[#211b17]">{value || "—"}</dd>
            </div>)}
          </dl>
        </section>

        <section className={card}>
          <SectionHeader title="Consent statement"
            subtitle={published ? `Current published version ${published.version} · Effective ${displayDate(published.effectiveAt)}` : "No published version."}
            actions={drafts.length > 0
              ? <button type="button" className={primary} disabled={busy} onClick={() => edit(drafts[0])}>Edit draft</button>
              : <button type="button" className={primary} disabled={busy} onClick={create}>Create new version</button>} />
          {published && <Statement key={published.id} version={published} />}
          {drafts.length > 1 && <Notice tone="warning">There are multiple drafts. Review the version number before editing or publishing.</Notice>}
          {dirty && <p id="preview-save-hint" className="mt-[12px] text-[11px] font-semibold text-[#8a5a00]">Save the draft to preview it</p>}
          {drafts.map((draft) => <div key={draft.id} className="mt-[14px] flex flex-wrap items-center gap-[6px] rounded-[10px] border border-[#f2dcaa] bg-[#fffaf0] px-[12px] py-[10px]">
            <span className="mr-auto flex items-center gap-[8px] text-[12px] font-semibold text-[#211b17]">Version {draft.version} · Draft</span>
            <button type="button" className={button} disabled={busy} onClick={() => edit(draft)}>Edit</button>
            <button type="button" className={button} disabled={busy || dirty} aria-describedby={dirty ? "preview-save-hint" : undefined} onClick={() => preview(draft)}>Preview</button>
            <button type="button" className={`${button} border-[#c75100] text-[#c75100] hover:bg-[#fbebe2]`} disabled={busy} onClick={() => openPublish(draft)}>Publish</button>
          </div>)}
        </section>

        {editing && <section className={card} aria-label="Edit draft">
          <SectionHeader title={`Edit draft · Version ${editing.version}`}
            actions={<button type="button" className={button} disabled={busy} onClick={leaveEditor}>Close editor</button>} />
          <div className="mt-[14px] grid gap-[14px] lg:grid-cols-2">
            {(["th", "en"] as const).map((lang) => <label key={lang} className="block text-[11px] font-semibold text-[#625b56]">{languageName[lang]}
              <textarea className={`${ui.textarea} mt-[6px] block min-h-56 resize-y font-normal`} lang={lang} maxLength={20000}
                value={text[lang]} onChange={(event) => setText((previous) => ({ ...previous, [lang]: event.target.value }))} />
              <span className="mt-[5px] block text-right text-[10px] font-normal text-[#827a74]">{text[lang].length} / 20,000 characters</span>
            </label>)}
          </div>
          <div className="mt-[12px] flex flex-wrap items-center justify-end gap-[10px]">
            {dirty && <p className="mr-auto text-[11px] font-semibold text-[#8a5a00]">You have unsaved changes.</p>}
            <button type="button" className={primary} disabled={busy || !dirty} onClick={save}>Save draft</button>
          </div>
        </section>}

        {selected && <section className={card} aria-label="Selected version">
          <SectionHeader title={`Version ${selected.version} · ${selected.status}`} subtitle={`Effective ${displayDate(selected.effectiveAt)}`}
            actions={<button type="button" className={button} onClick={() => setSelected(null)}>Close version</button>} />
          <Statement key={selected.id} version={selected} />
        </section>}

        <section className={card}>
          <SectionHeader title="Version history" subtitle="Counts include distinct patients who signed each version, including withdrawn consents." />
          {versions.length === 0 ? <p className="mt-[12px] text-[12px] text-[#827a74]">No versions yet</p> : <div className="mt-[12px] overflow-x-auto rounded-[10px] border border-[#efe9e5]"><table className={`${ui.table} min-w-[640px]`}>
            <thead><tr className={ui.headRow}>{["Version", "Status", "Effective date", "Author", "Patients who signed"].map((item) => <th scope="col" className={th} key={item}>{item}</th>)}</tr></thead>
            <tbody>{versions.map((version) => <tr key={version.id} className={`${ui.row} cursor-pointer`} onClick={() => { if (!busy) openVersion(version.id); }}>
              <td className={ui.td}><button type="button" className={ui.linkButton} disabled={busy} onClick={(event) => { event.stopPropagation(); openVersion(version.id); }}>Version {version.version}</button></td>
              <td className={ui.td}><Badge tone={STATUS_TONES[version.status] ?? "neutral"}>{version.status}</Badge></td>
              <td className={`${ui.tdMuted} whitespace-nowrap`}>{displayDate(version.effectiveAt)}</td>
              <td className={ui.tdMuted}>Not available</td>
              <td className={ui.td}>{version.signedPatientCount}</td>
            </tr>)}</tbody></table></div>}
        </section>

        <section className={card}>
          <SectionHeader title="Outdated consents" subtitle="Active patients whose latest valid consent refers to an earlier published version." />
          {!published ? <p className="mt-[12px] text-[12px] text-[#827a74]">Publish a statement to see outdated consents.</p>
            : outdated.length === 0 ? <p className="mt-[12px] text-[12px] text-[#827a74]">No patients with outdated consents.</p>
            : <div className="mt-[12px] overflow-x-auto rounded-[10px] border border-[#efe9e5]"><table className={`${ui.table} min-w-[560px]`}><thead><tr className={ui.headRow}>
              {["Patient", "HN", "Signed version", "Signed date"].map((item) => <th className={th} scope="col" key={item}>{item}</th>)}</tr></thead>
              <tbody>{outdated.map((patient) => <tr key={patient.id} className={ui.row}>
                <td className={`${ui.td} font-semibold`}>{patient.firstName} {patient.lastName}</td>
                <td className={`${ui.td} font-mono text-[10.5px] text-[#625b56]`}>{patient.patientHn}</td>
                <td className={ui.td}>{patient.consentVersion}</td>
                <td className={`${ui.tdMuted} whitespace-nowrap`}>{displayDate(patient.consentedAt)}</td>
              </tr>)}</tbody></table></div>}
        </section>
      </>}
    </HospitalAdminShell>
    {dialog && dialogVersion && <Dialog busy={busy} title={dialog === "preview" ? `Preview · Version ${dialogVersion.version}` : `Publish · Version ${dialogVersion.version}`} onClose={() => { if (!busy) { setDialog(null); setActionError(null); } }}>
      {dialog === "preview" ? <Statement version={dialogVersion} /> : <>
        <p className="mt-[6px] text-[12px] text-[#625b56]">Review both saved translations before publishing.</p>
        {(["th", "en"] as const).map((lang) => <div key={lang} className="mt-[12px]"><h3 className="text-[11px] font-semibold text-[#625b56]">{languageName[lang]}</h3>
          <div lang={lang} className="mt-[6px] max-h-36 overflow-auto whitespace-pre-wrap rounded-[10px] border border-[#efe9e5] bg-[#fdfcfa] p-[12px] text-[12px] leading-[1.6] text-[#38322e]">{dialogVersion.translations[lang] || "No text for this language."}</div></div>)}
        {(!dialogVersion.translations.th?.trim() || !dialogVersion.translations.en?.trim()) && <Notice tone="error">Both Thai and English statements must be non-empty before publishing.</Notice>}
        <div className="mt-[16px] rounded-[10px] border border-[#f2dcaa] bg-[#fffaf0] px-[12px] py-[10px]">
          <p className="text-[11px] font-semibold text-[#8a5a00]">Effective immediately</p>
          <label className="mt-[6px] flex cursor-pointer items-center gap-[8px] text-[12px] text-[#38322e]"><input className="size-[15px] accent-[#c75100]" type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> A published version cannot be edited.</label>
        </div>
        <div className="mt-[18px] flex justify-end gap-[8px]">
          <button type="button" className={ui.secondaryButton} disabled={busy} onClick={() => { setDialog(null); setActionError(null); }}>Cancel</button>
          <button type="button" className={ui.primaryButton} disabled={busy || !confirmed || !dialogVersion.translations.th?.trim() || !dialogVersion.translations.en?.trim()} onClick={publish}>Confirm publish</button>
        </div>
      </>}
      {actionError && <Notice role="alert" tone="error">{actionError}</Notice>}
    </Dialog>}
  </>;
}
