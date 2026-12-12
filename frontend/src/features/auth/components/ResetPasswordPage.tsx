"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import AuthSplitLayout from "@/features/auth/components/AuthSplitLayout";
import { resetPassword } from "@/features/auth/api/password-reset";
import {
  PASSWORD_RESET_ORIGINS,
  PASSWORD_RULE_MESSAGE,
  isAcceptablePassword,
  readPasswordResetOrigin,
  type PasswordResetOrigin,
} from "@/features/auth/password-reset-origin";
import { ApiClientError } from "@/lib/api-client";

const INVALID_LINK_MESSAGE = "The password reset link is invalid or expired";

const INPUT_CLASS =
  "h-[44px] w-full rounded-[10px] border border-[#e4dfdb] bg-white px-3 pr-16 text-[12px] text-[#211b17] outline-none transition placeholder:text-[#85807c] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15";
const BUTTON_CLASS =
  "mt-5 h-[46px] w-full rounded-[10px] bg-[#c75100] text-[13px] font-semibold text-white transition hover:bg-[#ae4700] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c75100] active:bg-[#963d00] disabled:cursor-not-allowed disabled:opacity-60";
const LINK_CLASS =
  "text-[12px] font-semibold text-[#c95708] hover:text-[#a84400] focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]";
const LABEL_CLASS = "mb-1 block text-[11px] font-semibold text-[#625b56]";

interface ResetPasswordPageProps {
  token: string;
}

export default function ResetPasswordPage({ token }: ResetPasswordPageProps) {
  // Captured once: the address bar is cleared below, and later renders may not carry it.
  const [resetToken] = useState(token);
  const submitting = useRef(false);
  const [origin, setOrigin] = useState<PasswordResetOrigin>("login");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(resetToken ? "" : INVALID_LINK_MESSAGE);
  const config = PASSWORD_RESET_ORIGINS[origin];

  useEffect(() => {
    setOrigin(readPasswordResetOrigin());
    // Keep the single-use token out of the address bar and browser history
    // (Next.js supports native history.replaceState without a re-render).
    if (window.location.search) {
      window.history.replaceState(null, "", "/reset-password");
    }
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !resetToken) return;

    const form = new FormData(event.currentTarget);
    const password = form.get("newPassword");
    const confirmation = form.get("confirmPassword");
    if (typeof password !== "string" || typeof confirmation !== "string") return;

    if (!isAcceptablePassword(password)) {
      setError(PASSWORD_RULE_MESSAGE);
      return;
    }
    if (password !== confirmation) {
      setError("The passwords do not match");
      return;
    }

    submitting.current = true;
    setError("");
    setLoading(true);
    try {
      await resetPassword(resetToken, password);
      setDone(true);
    } catch (caught) {
      if (caught instanceof ApiClientError && caught.kind === "validation") {
        setError(caught.message);
      } else if (caught instanceof ApiClientError && caught.kind === "network") {
        setError(caught.message);
      } else {
        setError("A server error occurred. Please try again later.");
      }
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  const linkInvalid = error === INVALID_LINK_MESSAGE;

  return (
    <AuthSplitLayout
      description="Choose a new password with at least 8 characters, including letters and numbers."
      domain="naillog.app"
      eyebrow={config.eyebrow}
      headline="Choose a new password"
    >
      <div className="w-full max-w-[376px]">
        <header className="mb-6">
          <h2 className="text-[24px] font-semibold leading-tight tracking-[-0.025em]">
            Reset password
          </h2>
        </header>

        {done ? (
          <div role="status">
            <p className="rounded-[10px] border border-[#e4dfdb] bg-white p-4 text-[12px] leading-[1.55] text-[#39332f]">
              Your password has been changed. You have been signed out of other
              devices; log in again with your new password.
            </p>
            <Link
              className={`${BUTTON_CLASS} flex items-center justify-center`}
              href={config.loginPath}
            >
              Go to log in
            </Link>
          </div>
        ) : linkInvalid ? (
          <div>
            <p className="text-[12px] text-[#b83d00]" role="alert">
              {INVALID_LINK_MESSAGE}. Request a new link and use it within 30
              minutes.
            </p>
            <Link
              className={`${BUTTON_CLASS} flex items-center justify-center`}
              href={`/forgot-password?from=${origin}`}
            >
              Request a new link
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="mb-3.5">
              <label className={LABEL_CLASS} htmlFor="newPassword">
                New password
              </label>
              <div className="relative">
                <input
                  autoComplete="new-password"
                  className={INPUT_CLASS}
                  id="newPassword"
                  name="newPassword"
                  required
                  type={passwordVisible ? "text" : "password"}
                />
                <button
                  aria-label={passwordVisible ? "Hide password" : "Show password"}
                  aria-pressed={passwordVisible}
                  className="absolute inset-y-0 right-3 text-[11px] font-semibold text-[#625b56] focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
                  onClick={() => setPasswordVisible((visible) => !visible)}
                  type="button"
                >
                  {passwordVisible ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            <label className={LABEL_CLASS} htmlFor="confirmPassword">
              Confirm new password
            </label>
            <input
              autoComplete="new-password"
              className={INPUT_CLASS}
              id="confirmPassword"
              name="confirmPassword"
              required
              type={passwordVisible ? "text" : "password"}
            />

            <p className="mt-2 text-[11px] text-[#69625e]">{PASSWORD_RULE_MESSAGE}.</p>

            {error && (
              <p className="mt-3 text-[12px] text-[#b83d00]" role="alert">
                {error}
              </p>
            )}

            <button className={BUTTON_CLASS} disabled={loading} type="submit">
              {loading ? "Saving…" : "Save new password"}
            </button>
          </form>
        )}
      </div>
    </AuthSplitLayout>
  );
}
