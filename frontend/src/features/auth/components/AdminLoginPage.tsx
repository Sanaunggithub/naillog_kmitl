"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import AuthSplitLayout from "@/features/auth/components/AuthSplitLayout";

// Backend address. Set NEXT_PUBLIC_API_URL in .env.local if it isn't localhost:3001.
const API_URL = `${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"}/api/v1`;

// Where to go after a successful admin login. Change to the real admin page.
const AFTER_LOGIN_PATH = "/";

// ASSUMPTION: when the admin belongs to several hospitals, the response looks like
// { requiresHospitalChoice: true, loginTicket: string, hospitals: { id, name }[] }.
// Not verified yet. Log in with a multi-hospital admin and check the
// console.log(data) output, then adjust this type.
type Hospital = { id: string; name: string };
type LoginResponse = {
  requiresHospitalChoice?: boolean;
  loginTicket?: string;
  hospitals?: Hospital[];
};

async function readError(res: Response, fallback: string) {
  try {
    const data = await res.json();
    if (typeof data?.message === "string") return data.message;
    if (Array.isArray(data?.message)) return data.message.join(", ");
  } catch {
    // no JSON body
  }
  return fallback;
}

export default function HospitalAdminLoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [keepLoggedIn, setKeepLoggedIn] = useState(false);

  // Set only when the backend asks the admin to choose a hospital.
  const [loginTicket, setLoginTicket] = useState("");
  const [hospitals, setHospitals] = useState<Hospital[]>([]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    const form = new FormData(event.currentTarget);

    try {
      const res = await fetch(`${API_URL}/auth/hospital-admin/login`, {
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
        setError(
          await readError(res, "Login failed. Check your details and try again."),
        );
        return;
      }

      const data: LoginResponse = await res.json();
      console.log(data); // remove before committing

      if (data.requiresHospitalChoice && data.loginTicket && data.hospitals?.length) {
        setLoginTicket(data.loginTicket);
        setHospitals(data.hospitals);
        return;
      }

      router.push(AFTER_LOGIN_PATH);
    } catch {
      setError("Can't reach the server. Try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSelectHospital(hospitalId: string) {
    setError("");
    setLoading(true);

    try {
      const res = await fetch(`${API_URL}/auth/select-hospital`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ loginTicket, hospitalId }),
      });

      if (!res.ok) {
        setError(await readError(res, "Couldn't select that hospital."));
        return;
      }

      router.push(AFTER_LOGIN_PATH);
    } catch {
      setError("Can't reach the server. Try again.");
    } finally {
      setLoading(false);
    }
  }

  const choosingHospital = hospitals.length > 0;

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
                  className="h-[46px] w-full rounded-[10px] border border-[#e4dfdb] bg-white px-3 text-left text-[13px] font-semibold text-[#211b17] transition hover:border-[#c95708] disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={loading}
                  key={hospital.id}
                  onClick={() => handleSelectHospital(hospital.id)}
                  type="button"
                >
                  {hospital.name}
                </button>
              ))}
            </div>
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
                <input
                  autoComplete="current-password"
                  className="h-[44px] w-full rounded-[10px] border border-[#e4dfdb] bg-white px-3 text-[12px] text-[#211b17] outline-none transition placeholder:text-[#85807c] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15"
                  id="password"
                  name="password"
                  placeholder="Your password"
                  required
                  type="password"
                />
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
                <button
                  className="shrink-0 text-[12px] font-semibold text-[#c95708] hover:text-[#a84400] focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
                  type="button"
                >
                  Forgot password?
                </button>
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