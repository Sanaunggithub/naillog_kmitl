"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  clearLoginChoice,
  parseLoginChoice,
  saveLoginChoice,
} from "@/features/auth/api/clinical-login-choice";

// Backend address. Set NEXT_PUBLIC_API_URL in .env.local (then restart the dev server).
const API_URL = `${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"}/api/v1`;

function BackIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-[21px]"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

function PersonIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-[20px]"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M5 21v-2a7 7 0 0 1 14 0v2" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-[20px]"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      <rect height="11" rx="2" width="16" x="4" y="10" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function EyeIcon({ visible }: { visible: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className="size-[21px]"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {visible && <path d="m4 4 16 16" />}
    </svg>
  );
}

function BrandMark() {
  return (
    <div
      aria-label="Naillog"
      className="flex size-[60px] items-center justify-center rounded-[18px] bg-[#f45b0a]"
    >
      <span className="size-[18px] rounded-full bg-white" />
    </div>
  );
}

export default function ClinicalLoginPage() {
  const router = useRouter();
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [keepLoggedIn, setKeepLoggedIn] = useState(true);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    const form = new FormData(event.currentTarget);

    try {
      const res = await fetch(`${API_URL}/auth/app/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include", // lets the server set the login cookie
        body: JSON.stringify({
          identifier: form.get("identity"),
          password: form.get("password"),
          keepLoggedIn,
        }),
      });

      if (!res.ok) {
        setError("Login failed. Check your details and try again.");
        return;
      }

      // FR-AUTH-05: several hospitals means no session yet; choose one first.
      clearLoginChoice();
      const choice = parseLoginChoice(await res.json().catch(() => null));
      if (choice) {
        saveLoginChoice(choice);
        router.push("/choose-hospital");
        return;
      }

      router.push("/doctor/home");
    } catch {
      setError("Can't reach the server. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#faf8f5] px-[22px] py-[34px] sm:px-8 sm:py-9 md:px-10 md:py-10 lg:px-11 lg:py-[42px]">
      <div className="mx-auto flex min-h-[calc(100vh-68px)] w-full max-w-[520px] flex-col sm:min-h-[calc(100vh-72px)] md:min-h-[calc(100vh-80px)] lg:min-h-[calc(100vh-84px)]">
        <Link
          aria-label="Back to welcome page"
          className="flex size-[48px] shrink-0 items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[#625b56] transition hover:bg-[#f7f4f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
          href="/"
        >
          <BackIcon />
        </Link>

        <section className="mt-[30px] sm:mt-[32px]">
          <BrandMark />
          <h1 className="mt-[26px] text-[34px] font-semibold leading-[1.15] tracking-[-0.035em] text-[#211b17] sm:text-[36px]">
            Welcome back
          </h1>
          <p className="mt-[11px] max-w-[520px] text-[16px] leading-[1.55] text-[#716a65] sm:text-[17px]">
            Naillog for doctors and hospital staff. Use any email on your
            account, your national ID / passport number or your medical license
            number.
          </p>

          <form className="mt-[32px] sm:mt-[36px]" onSubmit={handleSubmit}>
            <div>
              <label
                className="mb-[8px] block text-[14px] font-semibold text-[#625b56] sm:text-[15px]"
                htmlFor="clinical-identity"
              >
                Email, national ID / passport, or license no.
              </label>
              <div className="flex h-[54px] items-center gap-[14px] rounded-[14px] border border-[#e4dfdb] bg-white px-[16px] text-[#827a74] transition focus-within:border-[#c95708] focus-within:ring-2 focus-within:ring-[#c95708]/15 sm:h-[56px]">
                <PersonIcon />
                <input
                  autoComplete="username"
                  className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-[#211b17] outline-none placeholder:text-[#aaa39d] sm:text-[16px]"
                  id="clinical-identity"
                  name="identity"
                  placeholder="name@hospital.org"
                  required
                />
              </div>
            </div>

            <div className="mt-[18px]">
              <label
                className="mb-[8px] block text-[14px] font-semibold text-[#625b56] sm:text-[15px]"
                htmlFor="clinical-password"
              >
                Password
              </label>
              <div className="flex h-[54px] items-center gap-[14px] rounded-[14px] border border-[#e4dfdb] bg-white px-[16px] text-[#827a74] transition focus-within:border-[#c95708] focus-within:ring-2 focus-within:ring-[#c95708]/15 sm:h-[56px]">
                <LockIcon />
                <input
                  autoComplete="current-password"
                  className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-[#211b17] outline-none placeholder:text-[#aaa39d] sm:text-[16px]"
                  id="clinical-password"
                  name="password"
                  placeholder="Your password"
                  required
                  type={passwordVisible ? "text" : "password"}
                />
                <button
                  aria-label={passwordVisible ? "Hide password" : "Show password"}
                  aria-pressed={passwordVisible}
                  className="flex size-8 shrink-0 items-center justify-center rounded-full text-[#827a74] transition hover:bg-[#f7f4f1] hover:text-[#39332f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#c95708]"
                  onClick={() => setPasswordVisible((visible) => !visible)}
                  type="button"
                >
                  <EyeIcon visible={passwordVisible} />
                </button>
              </div>
            </div>

            <div className="mt-[30px] flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
              <label className="flex cursor-pointer items-center gap-[11px] text-[14px] text-[#39332f] sm:text-[15px]">
                <input
                  checked={keepLoggedIn}
                  className="size-[26px] cursor-pointer rounded-[7px] accent-[#d94b00]"
                  name="remember"
                  onChange={(event) => setKeepLoggedIn(event.target.checked)}
                  type="checkbox"
                />
                Keep me logged in
              </label>
              <Link
                className="text-[14px] font-semibold text-[#d64c00] transition hover:text-[#ae3e00] focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:text-[15px]"
                href="/forgot-password?from=login"
              >
                Forgot password?
              </Link>
            </div>

            {error && (
              <p
                className="mt-[24px] text-[14px] text-[#b83d00] sm:text-[15px]"
                role="alert"
              >
                {error}
              </p>
            )}

            <button
              className="mt-[36px] flex h-[58px] w-full items-center justify-center rounded-[15px] bg-[#d94b00] text-[16px] font-semibold text-white shadow-[0_8px_16px_rgba(181,66,0,0.14)] transition hover:bg-[#c94300] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#c75100] active:translate-y-px active:bg-[#b83d00] disabled:cursor-not-allowed disabled:opacity-60 md:mt-[32px] md:h-[56px]"
              disabled={loading}
              type="submit"
            >
              {loading ? "Logging in…" : "Log in"}
            </button>
          </form>
        </section>

        <footer className="mt-auto pt-[48px] text-center text-[14px] leading-[1.5] text-[#716a65] sm:text-[15px]">
          Hospital admin?{" "}
          <Link
            className="font-semibold text-[#d64c00] transition hover:text-[#ae3e00] focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
            href="/hospital-admin"
          >
            Go to the admin login
          </Link>
        </footer>
      </div>
    </main>
  );
}