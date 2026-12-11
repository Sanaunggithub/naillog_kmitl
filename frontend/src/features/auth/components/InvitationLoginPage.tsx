"use client";

import { useState } from "react";
import type { AcceptExistingInvitation } from "@/features/invitations/api/public-invitations";
import { inputClass, buttonClass } from "./invitation-form-styles";

interface Props {
  token: string;
  busy: boolean;
  onSubmit: (input: AcceptExistingInvitation) => void;
  onSwitch: () => void;
}

export default function InvitationLoginPage({ token, busy, onSubmit, onSwitch }: Props) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");

  return (
    <>
      <h1 className="mt-8 text-[32px] font-semibold tracking-[-0.035em]">Log in to accept</h1>
      <p className="mt-2 text-[#716a65]">Verify your existing account to add this invitation.</p>
      <form className="mt-7 space-y-5" onSubmit={(event) => {
        event.preventDefault();
        onSubmit({ token, identifier: identifier.trim(), password, emailForHospital: email.trim() });
      }}>
        <label className="block font-semibold text-[#625b56]">
          Email, national ID / passport, or license no.
          <input className={inputClass} autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required maxLength={254} />
        </label>
        <label className="block font-semibold text-[#625b56]">
          Password
          <input className={inputClass} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required maxLength={72} />
        </label>
        <label className="block font-semibold text-[#625b56]">
          Email for this hospital
          <input className={inputClass} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} />
        </label>
        <p className="text-sm text-[#716a65]">Use the account that owns the email address on the invitation.</p>
        <button className="font-semibold text-[#d64c00]" type="button" onClick={onSwitch} disabled={busy}>I&apos;m new to Naillog</button>
        <button className={buttonClass} type="submit" disabled={busy}>
          {busy ? <><span className="inline-block size-4 animate-spin rounded-full border-2 border-white border-t-transparent" aria-hidden="true" /> Accepting...</> : "Verify account and join"}
        </button>
      </form>
    </>
  );
}
