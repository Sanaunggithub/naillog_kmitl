"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import AuthSplitLayout from "@/features/auth/components/AuthSplitLayout";
import { ApiClientError } from "@/lib/api-client";
import {
  hospitalAdminLogin,
  selectHospital,
  type HospitalAdminOption,
} from "@/features/auth/api/hospital-admin-login";

const AFTER_LOGIN_PATH = "/hospital-admin/users";

export default function HospitalAdminLoginPage() {
  const router = useRouter();
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [keepLoggedIn, setKeepLoggedIn] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [loginTicket, setLoginTicket] = useState<string | null>(null);
  const [hospitals, setHospitals] = useState<HospitalAdminOption[]>([]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;

    const form = new FormData(event.currentTarget);
    const identifier = form.get("identity");
    const password = form.get("password");
    if (typeof identifier !== "string" || typeof password !== "string") return;

    submitting.current = true;
    setError("");
    setLoading(true);

    try {
      const result = await hospitalAdminLogin(
        identifier,
        password,
        keepLoggedIn,
      );

      if (result.requiresHospitalChoice) {
        setLoginTicket(result.loginTicket);
        setHospitals(result.hospitals);
        return;
      }

      router.push(AFTER_LOGIN_PATH);
    } catch (caught) {
      setError(getLoginErrorMessage(caught));
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  async function handleSelectHospital(hospitalId: string) {
    if (!loginTicket || submitting.current) return;

    submitting.current = true;
    setError("");
    setLoading(true);

    try {
      await selectHospital(loginTicket, hospitalId);
      router.push(AFTER_LOGIN_PATH);
    } catch (caught) {
      setError(getLoginErrorMessage(caught));
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  function abandonHospitalChoice() {
    setLoginTicket(null);
    setHospitals([]);
    setError("");
  }

  const choosingHospital = loginTicket !== null;

  return (
    <AuthSplitLayout
      description="Invite doctors and staff, manage their roles, and look after your hospital's patient records. Every change is recorded in the audit log."
      domain="admin.naillog.app"
      eyebrow="Hospital admin"
      headline="Manage your hospital’s people and records"
    >
      <div className="w-full max-w-[376px]">
        {choosingHospital ? (
          <>
            <header className="mb-6">
              <h2 className="text-[24px] font-semibold leading-tight tracking-[-0.025em]">
                Choose a hospital
              </h2>
              <p className="mt-1 text-[12px] leading-[1.45] text-[#69625e]">
                Your account is an admin at more than one hospital.
              </p>
            </header>

            <div className="flex flex-col gap-3">
              {hospitals.map((hospital) => (
                <button
                  aria-label={`Choose ${hospital.name}`}
                  className="min-h-[64px] w-full rounded-[10px] border border-[#e4dfdb] bg-white px-3 py-2 text-left text-[13px] text-[#211b17] transition hover:border-[#c95708] disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={loading}
                  key={hospital.id}
                  onClick={() => handleSelectHospital(hospital.id)}
                  type="button"
                >
                  <span className="block font-semibold">{hospital.name}</span>
                  <span className="mt-1 block text-[11px] text-[#69625e]">
                    {hospital.address}
                  </span>
                  <span className="mt-1 block text-[11px] text-[#69625e]">
                    {hospital.roles.map(formatRole).join(", ")}
                  </span>
                </button>
              ))}
            </div>
            <button
              className="mt-4 text-[12px] font-semibold text-[#c95708] hover:text-[#a84400]"
              disabled={loading}
              onClick={abandonHospitalChoice}
              type="button"
            >
              Back to log in
            </button>
          </>
        ) : (
          <>
            <header className="mb-6">
              <h2
                className="text-[24px] font-semibold leading-tight tracking-[-0.025em]"
                id="login-title"
              >
                Hospital Admin Log In
              </h2>
              <p className="mt-1 text-[12px] leading-[1.45] text-[#69625e]">
                Use an email on your account, or your national ID / passport
                number.
              </p>
            </header>

            <form onSubmit={handleSubmit}>
              <div className="mb-3.5">
                <label
                  className="mb-1 block text-[11px] font-semibold text-[#625b56]"
                  htmlFor="identity"
                >
                  Email, or national ID / passport no.
                </label>
                <input
                  autoComplete="username"
                  className="h-[44px] w-full rounded-[10px] border border-[#e4dfdb] bg-white px-3 text-[12px] text-[#211b17] outline-none transition placeholder:text-[#85807c] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15"
                  id="identity"
                  name="identity"
                  placeholder="name@hospital.org"
                  required
                />
              </div>

              <div>
                <label
                  className="mb-1 block text-[11px] font-semibold text-[#625b56]"
                  htmlFor="password"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    autoComplete="current-password"
                    className="h-[44px] w-full rounded-[10px] border border-[#e4dfdb] bg-white px-3 pr-16 text-[12px] text-[#211b17] outline-none transition placeholder:text-[#85807c] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15"
                    id="password"
                    name="password"
                    placeholder="Your password"
                    required
                    type={passwordVisible ? "text" : "password"}
                  />
                  <button
                    aria-label={
                      passwordVisible ? "Hide password" : "Show password"
                    }
                    aria-pressed={passwordVisible}
                    className="absolute inset-y-0 right-3 text-[11px] font-semibold text-[#625b56] focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
                    onClick={() => setPasswordVisible((visible) => !visible)}
                    type="button"
                  >
                    {passwordVisible ? "Hide" : "Show"}
                  </button>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-3">
                <label className="flex cursor-pointer items-center gap-2.5 text-[12px] text-[#39332f]">
                  <input
                    checked={keepLoggedIn}
                    className="size-[18px] cursor-pointer accent-[#c95708]"
                    name="remember"
                    onChange={(event) => setKeepLoggedIn(event.target.checked)}
                    type="checkbox"
                  />
                  Keep me logged in on this device
                </label>
                <Link
                  className="shrink-0 text-[12px] font-semibold text-[#c95708] hover:text-[#a84400] focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
                  href="/forgot-password?from=hospital-admin"
                >
                  Forgot password?
                </Link>
              </div>

              <button
                className="mt-5 h-[46px] w-full rounded-[10px] bg-[#c75100] text-[13px] font-semibold text-white transition hover:bg-[#ae4700] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c75100] active:bg-[#963d00] disabled:cursor-not-allowed disabled:opacity-60"
                disabled={loading}
                type="submit"
              >
                {loading ? "Logging in…" : "Log in"}
              </button>
            </form>

            <p className="mx-auto mt-4 max-w-[370px] text-center text-[11px] leading-[1.5] text-[#89827d]">
              If you are an admin at several hospitals, you&apos;ll choose one
              next. Doctors and staff log in on the Naillog app.
            </p>
          </>
        )}

        {error && (
          <p
            className="mt-4 text-center text-[12px] text-[#b83d00]"
            role="alert"
          >
            {error}
          </p>
        )}
      </div>
    </AuthSplitLayout>
  );
}

function formatRole(role: HospitalAdminOption["roles"][number]): string {
  return role
    .split("_")
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}

function getLoginErrorMessage(error: unknown): string {
  if (!(error instanceof ApiClientError)) {
    return "An unexpected error occurred. Please try again.";
  }

  if (error.kind === "network") return error.message;
  if (error.kind === "server") {
    return "A server error occurred. Please try again later.";
  }
  return error.message;
}