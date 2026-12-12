"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import AuthSplitLayout from "@/features/auth/components/AuthSplitLayout";
import { requestPasswordReset } from "@/features/auth/api/password-reset";
import {
  PASSWORD_RESET_ORIGINS,
  rememberPasswordResetOrigin,
  type PasswordResetOrigin,
} from "@/features/auth/password-reset-origin";
import { ApiClientError } from "@/lib/api-client";

const GENERIC_SENT_MESSAGE =
  "If an account matches the details you entered, we have sent password reset instructions to its email address. The link is valid for 30 minutes.";

const INPUT_CLASS =
  "h-[44px] w-full rounded-[10px] border border-[#e4dfdb] bg-white px-3 text-[12px] text-[#211b17] outline-none transition placeholder:text-[#85807c] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15";
const BUTTON_CLASS =
  "mt-5 h-[46px] w-full rounded-[10px] bg-[#c75100] text-[13px] font-semibold text-white transition hover:bg-[#ae4700] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c75100] active:bg-[#963d00] disabled:cursor-not-allowed disabled:opacity-60";
const LINK_CLASS =
  "text-[12px] font-semibold text-[#c95708] hover:text-[#a84400] focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]";

interface ForgotPasswordPageProps {
  origin: PasswordResetOrigin;
}

export default function ForgotPasswordPage({ origin }: ForgotPasswordPageProps) {
  const config = PASSWORD_RESET_ORIGINS[origin];
  const submitting = useRef(false);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    rememberPasswordResetOrigin(origin);
  }, [origin]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;

    const identifier = new FormData(event.currentTarget).get("identifier");
    if (typeof identifier !== "string" || !identifier.trim()) return;

    submitting.current = true;
    setError("");
    setLoading(true);
    try {
      await requestPasswordReset(identifier.trim());
      // Same confirmation whatever the outcome, so nobody learns which accounts exist.
      setSent(true);
    } catch (caught) {
      if (caught instanceof ApiClientError && caught.kind === "network") {
        setError(caught.message);
      } else {
        setError("A server error occurred. Please try again later.");
      }
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  return (
    <AuthSplitLayout
      description="Enter the details you sign in with and we will email you a link to choose a new password."
      domain="naillog.app"
      eyebrow={config.eyebrow}
      headline="Reset your password"
    >
      <div className="w-full max-w-[376px]">
        <header className="mb-6">
          <h2 className="text-[24px] font-semibold leading-tight tracking-[-0.025em]">
            Forgot password
          </h2>
          <p className="mt-1 text-[12px] leading-[1.45] text-[#69625e]">
            We will send a reset link to the email address on your account.
          </p>
        </header>

        {sent ? (
          <p
            className="rounded-[10px] border border-[#e4dfdb] bg-white p-4 text-[12px] leading-[1.55] text-[#39332f]"
            role="status"
          >
            {GENERIC_SENT_MESSAGE}
          </p>
        ) : (
          <form onSubmit={handleSubmit}>
            <label
              className="mb-1 block text-[11px] font-semibold text-[#625b56]"
              htmlFor="identifier"
            >
              {config.identifierLabel}
            </label>
            <input
              autoComplete="username"
              className={INPUT_CLASS}
              id="identifier"
              name="identifier"
              placeholder={config.identifierPlaceholder}
              required
              type="text"
            />

            {error && (
              <p className="mt-3 text-[12px] text-[#b83d00]" role="alert">
                {error}
              </p>
            )}

            <button className={BUTTON_CLASS} disabled={loading} type="submit">
              {loading ? "Sending…" : "Send reset link"}
            </button>
          </form>
        )}

        <p className="mt-5 text-center">
          <Link className={LINK_CLASS} href={config.loginPath}>
            Back to log in
          </Link>
        </p>
      </div>
    </AuthSplitLayout>
  );
}
