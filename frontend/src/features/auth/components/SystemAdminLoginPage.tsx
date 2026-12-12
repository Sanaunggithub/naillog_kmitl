"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import AuthSplitLayout from "@/features/auth/components/AuthSplitLayout";
import { ApiClientError } from "@/lib/api-client";
import { systemAdminLogin } from "@/features/auth/api/system-admin-login";

const GENERIC_LOGIN_ERROR = "The details you entered are incorrect";

export default function SystemAdminLoginPage() {
  const router = useRouter();
  const submitting = useRef(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [keepLoggedIn, setKeepLoggedIn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;

    const form = new FormData(event.currentTarget);
    const email = form.get("email");
    const password = form.get("password");
    if (typeof email !== "string" || typeof password !== "string") return;

    submitting.current = true;
    setError("");
    setLoading(true);

    try {
      await systemAdminLogin(email, password, keepLoggedIn);
      router.push("/system-admin/hospitals");
    } catch (caught) {
      if (caught instanceof ApiClientError) {
        if (caught.kind === "network") {
          setError(caught.message);
        } else if (caught.kind === "validation") {
          setError(caught.message);
        } else if (caught.kind === "unauthorized") {
          setError(
            caught.message === GENERIC_LOGIN_ERROR
              ? GENERIC_LOGIN_ERROR
              : caught.message,
          );
        } else if (caught.kind === "server") {
          setError("A server error occurred. Please try again later.");
        } else {
          setError(caught.message);
        }
      } else {
        setError("An unexpected error occurred. Please try again.");
      }
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  return (
    <AuthSplitLayout
      description="Hospitals, admin roles, accounts and backups. Patient records are not accessible here."
      domain="sysadmin.naillog.app"
      eyebrow="System admin"
      headline="Platform administration"
    >
      <div className="w-full max-w-[376px]">
        <header className="mb-6">
          <h2
            className="text-[24px] font-semibold leading-tight tracking-[-0.025em]"
            id="system-admin-login-title"
          >
            System admin log in
          </h2>
          <p className="mt-1 text-[12px] leading-[1.45] text-[#69625e]">
            Use your system admin email address.
          </p>
        </header>

        <form onSubmit={handleSubmit}>
          <div className="mb-3.5">
            <label
              className="mb-1 block text-[11px] font-semibold text-[#625b56]"
              htmlFor="email"
            >
              Email address
            </label>
            <input
              autoComplete="username"
              className="h-[44px] w-full rounded-[10px] border border-[#e4dfdb] bg-white px-3 text-[12px] text-[#211b17] outline-none transition placeholder:text-[#85807c] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15"
              id="email"
              name="email"
              placeholder="name@naillog.app"
              required
              type="email"
            />
          </div>

          <div className="mb-3.5">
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
              href="/forgot-password?from=system-admin"
            >
              Forgot password?
            </Link>
          </div>

          {error && (
            <p className="mt-3 text-[12px] text-[#b83d00]" role="alert">
              {error}
            </p>
          )}

          <button
            className="mt-5 h-[46px] w-full rounded-[10px] bg-[#c75100] text-[13px] font-semibold text-white transition hover:bg-[#ae4700] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c75100] active:bg-[#963d00] disabled:cursor-not-allowed disabled:opacity-60"
            disabled={loading}
            type="submit"
          >
            {loading ? "Logging in…" : "Log in"}
          </button>
        </form>

        <p className="mx-auto mt-4 max-w-[370px] text-center text-[11px] leading-[1.5] text-[#89827d]">
          Doctors and staff log in on the Naillog app.
        </p>
      </div>
    </AuthSplitLayout>
  );
}
