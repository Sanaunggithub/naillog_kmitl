"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import InvitationHeader from "./InvitationHeader";
import InvitationLoginPage from "./InvitationLoginPage";
import { buttonClass, inputClass } from "./invitation-form-styles";
import {
  acceptExistingInvitation, acceptNewInvitation, previewInvitation,
  type AcceptExistingInvitation, type AcceptNewInvitation, type InvitationPreview,
} from "@/features/invitations/api/public-invitations";
import { ApiClientError } from "@/lib/api-client";

const termsVersion = process.env.NEXT_PUBLIC_TERMS_VERSION?.trim() ?? "";
const termsUrl = process.env.NEXT_PUBLIC_TERMS_URL?.trim() ?? "";
const privacyUrl = process.env.NEXT_PUBLIC_PRIVACY_URL?.trim() ?? "";

function isSafePolicyUrl(url: string) {
  return /^\/(?!\/)/.test(url) || /^https:\/\//i.test(url);
}

const legalReady = termsVersion.length > 0 && termsVersion.length <= 30 &&
  isSafePolicyUrl(termsUrl) && isSafePolicyUrl(privacyUrl);

type NewForm = {
  firstName: string; lastName: string; title: string; gender: "" | "male" | "female" | "other";
  phoneNumber: string; identityDocumentType: "" | "thai_national_id" | "passport";
  identityDocumentNumber: string; medicalLicenseNumber: string; email: string;
  password: string; acceptTerms: boolean;
};

const emptyForm: NewForm = {
  firstName: "", lastName: "", title: "", gender: "", phoneNumber: "",
  identityDocumentType: "", identityDocumentNumber: "", medicalLicenseNumber: "",
  email: "", password: "", acceptTerms: false,
};

function validateNew(form: NewForm): string | null {
  if (!form.firstName.trim() || !form.lastName.trim()) return "First and last name are required.";
  if (!/^(?=.*[A-Za-z])(?=.*\d)[\s\S]{8,72}$/.test(form.password)) {
    return "Password must be 8–72 characters and contain letters and numbers.";
  }
  if (!form.acceptTerms) return "Please accept the Terms of Use and Privacy Policy.";
  if (form.phoneNumber.trim()) {
    const compact = form.phoneNumber.trim().replace(/[\s()-]/g, "");
    const normalized = compact.startsWith("+") ? compact : compact.startsWith("0")
      ? `+66${compact.slice(1)}` : compact.startsWith("66") ? `+${compact}` : `+66${compact}`;
    if (!/^\+[1-9]\d{7,14}$/.test(normalized)) return "Phone number is invalid.";
  }
  if (Boolean(form.identityDocumentType) !== Boolean(form.identityDocumentNumber.trim())) {
    return "Select an identity document type and enter its number.";
  }
  if (form.identityDocumentType === "thai_national_id" && !/^\d{13}$/.test(form.identityDocumentNumber.trim())) {
    return "Thai national ID must contain 13 digits.";
  }
  return null;
}

function NewAccountForm({ invitation, busy, onSubmit, onSwitch }: {
  invitation: InvitationPreview; busy: boolean;
  onSubmit: (input: Omit<AcceptNewInvitation, "token">) => void; onSwitch: () => void;
}) {
  const [form, setForm] = useState<NewForm>(emptyForm);
  const [showPassword, setShowPassword] = useState(false);
  const [validation, setValidation] = useState<string | null>(null);
  const doctor = invitation.roles.includes("doctor");
  const clinical = doctor || invitation.roles.includes("hospital_staff");
  const identity = invitation.roles.some((role) => role === "hospital_admin" || role === "hospital_staff");
  const set = <K extends keyof NewForm>(key: K, value: NewForm[K]) => setForm((current) => ({ ...current, [key]: value }));
  const passwordValid = /^(?=.*[A-Za-z])(?=.*\d)[\s\S]{8,72}$/.test(form.password);

  return (
    <>
      <h1 className="mt-8 text-[32px] font-semibold tracking-[-0.035em]">Create your account</h1>
      <p className="mt-2 text-[#716a65]">You&apos;ll use this account at every hospital you join.</p>
      <button className="mt-4 font-semibold text-[#d64c00]" type="button" onClick={onSwitch} disabled={busy}>I already have a Naillog account</button>
      <form className="mt-7 space-y-5" onSubmit={(event) => {
        event.preventDefault();
        const error = validateNew(form);
        setValidation(error);
        if (error || !legalReady) return;
        const personalInfo: AcceptNewInvitation["personalInfo"] = {
          firstName: form.firstName.trim(), lastName: form.lastName.trim(),
          ...(doctor && form.title.trim() && { title: form.title.trim() }),
          ...(clinical && form.gender && { gender: form.gender }),
          ...(form.phoneNumber.trim() && { phoneNumber: form.phoneNumber.trim() }),
          ...(identity && form.identityDocumentType && form.identityDocumentNumber.trim() && {
            identityDocumentType: form.identityDocumentType,
            identityDocumentNumber: form.identityDocumentNumber.trim(),
          }),
          ...(doctor && form.medicalLicenseNumber.trim() && { medicalLicenseNumber: form.medicalLicenseNumber.trim() }),
        };
        onSubmit({ personalInfo, ...(form.email.trim() && { email: form.email.trim() }),
          password: form.password, acceptTerms: true, termsVersion });
      }}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="font-semibold text-[#625b56]">First name<input className={inputClass} value={form.firstName} onChange={(e) => set("firstName", e.target.value)} required maxLength={60} autoComplete="given-name" /></label>
          <label className="font-semibold text-[#625b56]">Last name<input className={inputClass} value={form.lastName} onChange={(e) => set("lastName", e.target.value)} required maxLength={60} autoComplete="family-name" /></label>
        </div>
        {doctor && <label className="block font-semibold text-[#625b56]">Title (optional)<input className={inputClass} value={form.title} onChange={(e) => set("title", e.target.value)} maxLength={40} /></label>}
        {clinical && <label className="block font-semibold text-[#625b56]">Gender (optional)
          <select className={inputClass} value={form.gender} onChange={(e) => set("gender", e.target.value as NewForm["gender"])}>
            <option value="">Select gender</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option>
          </select>
        </label>}
        <label className="block font-semibold text-[#625b56]">Phone number (optional)<input className={inputClass} type="tel" value={form.phoneNumber} onChange={(e) => set("phoneNumber", e.target.value)} maxLength={32} autoComplete="tel" /></label>
        {identity && <>
          <label className="block font-semibold text-[#625b56]">Identity document (optional)
            <select className={inputClass} value={form.identityDocumentType} onChange={(e) => set("identityDocumentType", e.target.value as NewForm["identityDocumentType"])}>
              <option value="">Select document type</option><option value="thai_national_id">Thai national ID</option><option value="passport">Passport</option>
            </select>
          </label>
          <label className="block font-semibold text-[#625b56]">Identity document number<input className={inputClass} value={form.identityDocumentNumber} onChange={(e) => set("identityDocumentNumber", e.target.value)} maxLength={30} /></label>
        </>}
        {doctor && <label className="block font-semibold text-[#625b56]">Medical license number (optional)<input className={inputClass} value={form.medicalLicenseNumber} onChange={(e) => set("medicalLicenseNumber", e.target.value)} maxLength={30} /></label>}
        <label className="block font-semibold text-[#625b56]">Email for this hospital (optional)
          <input className={inputClass} type="email" value={form.email} onChange={(e) => set("email", e.target.value)} maxLength={254} autoComplete="email" />
        </label>
        <p className="text-sm text-[#716a65]">Leave blank to use the address from your invitation.</p>
        <label className="block font-semibold text-[#625b56]">Password
          <input className={inputClass} type={showPassword ? "text" : "password"} value={form.password} onChange={(e) => set("password", e.target.value)} required maxLength={72} autoComplete="new-password" />
        </label>
        <p className="text-sm text-[#716a65]">Use 8–72 characters, including letters and numbers.{form.password && (passwordValid
          ? ` Strength hint: ${form.password.length >= 12 && /[A-Z]/.test(form.password) && /[^A-Za-z0-9]/.test(form.password) ? "stronger" : "basic"}; consider a longer, unique password.`
          : " Strength hint: does not yet meet the minimum rule.")}</p>
        <button className="font-semibold text-[#d64c00]" type="button" onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Hide password" : "Show password"}</button>
        {legalReady ? <label className="flex items-start gap-3 text-[#625b56]">
          <input type="checkbox" checked={form.acceptTerms} onChange={(e) => set("acceptTerms", e.target.checked)} />
          <span>I accept the <a className="text-[#d64c00] underline" href={termsUrl} target="_blank" rel="noreferrer">Terms of Use</a> and <a className="text-[#d64c00] underline" href={privacyUrl} target="_blank" rel="noreferrer">Privacy Policy</a> (version {termsVersion}).</span>
        </label> : <p role="alert" className="text-red-700">Account creation is unavailable because the terms and privacy policy are not configured. Please contact the administrator.</p>}
        {validation && <p role="alert" className="text-red-700">{validation}</p>}
        <button className={buttonClass} type="submit" disabled={busy || !legalReady}>
          {busy ? <><span className="inline-block size-4 animate-spin rounded-full border-2 border-white border-t-transparent" aria-hidden="true" /> Creating account...</> : "Create account and join"}
        </button>
      </form>
    </>
  );
}

export default function InvitationAccountPage() {
  const [token, setToken] = useState("");
  const [invitation, setInvitation] = useState<InvitationPreview | null>(null);
  const [flow, setFlow] = useState<"new" | "existing">("new");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [terminal, setTerminal] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const submitting = useRef(false);

  const load = useCallback(async (value: string, isActive: () => boolean = () => true) => {
    setLoading(true); setError(null); setTerminal(false);
    if (!value) {
      setError("This invitation link is missing its token. Ask the administrator for a new invitation.");
      setTerminal(true); setLoading(false); return;
    }
    try {
      const result = await previewInvitation(value);
      if (!isActive()) return;
      setInvitation(result); setFlow(result.suggestedFlow);
    } catch (caught) {
      if (!isActive()) return;
      if (caught instanceof ApiClientError && (caught.status === 410 || caught.status === 404)) {
        const reason = caught.code === "INVITATION_USED" ? "already been used" :
          caught.code === "INVITATION_EXPIRED" ? "expired" :
          caught.code === "INVITATION_REVOKED" ? "been revoked" : "not been found";
        setError(`This invitation has ${reason}. Ask the hospital administrator for a new invitation.`);
        setTerminal(true);
      } else {
        setError(caught instanceof ApiClientError
          ? caught.message.split(value).join("[redacted]")
          : "Unable to load the invitation. Please try again.");
      }
    } finally { if (isActive()) setLoading(false); }
  }, []);

  useEffect(() => {
    let active = true;
    const value = new URLSearchParams(window.location.search).get("token") ?? "";
    setToken(value);
    void load(value, () => active);
    return () => { active = false; };
  }, [load]);

  const submit = async (request:
    | { flow: "new"; input: AcceptNewInvitation }
    | { flow: "existing"; input: AcceptExistingInvitation }) => {
    if (submitting.current) return;
    submitting.current = true; setBusy(true); setError(null); setNotice(null);
    try {
      const result = request.flow === "new"
        ? await acceptNewInvitation(request.input)
        : await acceptExistingInvitation(request.input);
      if (!result.accepted) throw new Error("Invitation was not accepted.");
      setSuccess(true);
    } catch (caught) {
      if (caught instanceof ApiClientError && caught.status === 410) {
        const reason = caught.code === "INVITATION_USED" ? "already been used" :
          caught.code === "INVITATION_EXPIRED" ? "expired" :
          caught.code === "INVITATION_REVOKED" ? "been revoked" : "become unavailable";
        setError(`This invitation has ${reason}. Ask the hospital administrator for a new invitation.`);
        setTerminal(true);
      } else if (caught instanceof ApiClientError && caught.status === 404) {
        setError("This invitation was not found. Ask the hospital administrator for a new invitation."); setTerminal(true);
      } else if (caught instanceof ApiClientError && caught.status === 409 && caught.code === "WRONG_FLOW") {
        setFlow(request.flow === "new" ? "existing" : "new");
        setNotice("Please use the other account option to accept this invitation.");
      } else if (caught instanceof ApiClientError) {
        setError(token ? caught.message.split(token).join("[redacted]") : caught.message);
      } else {
        setError("Unable to accept the invitation. Please try again.");
      }
    } finally { submitting.current = false; setBusy(false); }
  };

  return <main className="min-h-screen bg-[#faf8f5] text-[#211b17]">
    <div className="mx-auto min-h-screen w-full max-w-[900px] px-5 pb-12 pt-[30px] sm:px-[30px] md:px-10 lg:px-12">
      {invitation && !terminal && <InvitationHeader invitation={invitation} />}
      {loading ? <p role="status" className="mt-8">Loading invitation...</p> :
        terminal ? <section className="mt-8"><h1 className="text-3xl font-semibold">Invitation unavailable</h1><p role="alert" className="mt-4">{error}</p></section> :
        !invitation ? <section className="mt-8"><p role="alert">{error}</p><button className={buttonClass + " mt-5"} onClick={() => void load(token)}>Retry</button></section> :
        success ? <section className="mt-8 space-y-4"><h1 className="text-3xl font-semibold">Invitation accepted</h1><p>Your access is ready. Please log in to continue.</p>
          {invitation.roles.includes("hospital_admin") && <Link className={buttonClass} href="/hospital-admin">Hospital admin login</Link>}
          {invitation.roles.some((role) => role === "doctor" || role === "hospital_staff") && <Link className={buttonClass} href="/login">Clinical login</Link>}
          {invitation.roles.includes("system_admin") && <Link className={buttonClass} href="/system-admin">System admin login</Link>}
        </section> : <>
          {notice && <p role="status" className="mt-5 text-[#625b56]">{notice}</p>}
          {error && <p role="alert" className="mt-5 text-red-700">{error}</p>}
          {flow === "new" ? <NewAccountForm invitation={invitation} busy={busy} onSwitch={() => { setFlow("existing"); setError(null); setNotice(null); }} onSubmit={(input) => void submit({ flow: "new", input: { token, ...input } })} /> :
            <InvitationLoginPage token={token} busy={busy} onSwitch={() => { setFlow("new"); setError(null); setNotice(null); }} onSubmit={(input) => void submit({ flow: "existing", input })} />}
        </>}
    </div>
  </main>;
}
