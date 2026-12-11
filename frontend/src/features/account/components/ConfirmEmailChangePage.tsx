"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiClientError } from "@/lib/api-client";
import { confirmEmailChange } from "@/features/account/api/account";
import { refreshClinicalIdentity } from "@/features/clinical-home/hooks/useClinicalIdentity";

type ConfirmationState =
  | "confirming"
  | "success"
  | "invalid"
  | "unavailable"
  | "login-required";

export default function ConfirmEmailChangePage() {
  const router = useRouter();
  const started = useRef(false);
  const [state, setState] = useState<ConfirmationState>("confirming");

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const url = new URL(window.location.href);
    const token = url.searchParams.get("token");
    if (url.searchParams.has("token")) {
      url.searchParams.delete("token");
      window.history.replaceState(
        window.history.state,
        "",
        `${url.pathname}${url.search}${url.hash}`,
      );
    }

    if (!token) {
      setState("invalid");
      return;
    }

    void confirmEmailChange(token)
      .then(() => {
        setState("success");
        void refreshClinicalIdentity();
      })
      .catch((error: unknown) => {
        if (error instanceof ApiClientError && error.status === 401) {
          setState("login-required");
          window.setTimeout(() => router.replace("/login"), 1800);
          return;
        }
        if (
          error instanceof ApiClientError &&
          (error.kind === "network" || error.kind === "server")
        ) {
          setState("unavailable");
          return;
        }
        setState("invalid");
      });
  }, [router]);

  const message =
    state === "confirming"
      ? "Confirming your email change…"
      : state === "success"
        ? "Your email change is confirmed."
        : state === "login-required"
          ? "Please sign in, then open the confirmation link again."
          : state === "unavailable"
            ? "We couldn’t confirm the change. Reopen the link from your email to try again."
            : "This link is invalid or has expired.";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#faf8f5] px-6 py-10">
      <section
        aria-live="polite"
        className="w-full max-w-[480px] rounded-[21px] border border-[#e5dfdb] bg-white p-6 text-center sm:p-8"
      >
        <h1 className="text-[22px] font-semibold leading-[1.3] text-[#211b17]">
          {state === "success" ? "Email confirmed" : "Confirm email change"}
        </h1>
        <p
          className="mt-3 text-[15px] leading-[1.5] text-[#625b56]"
          role={state === "invalid" || state === "login-required" ? "alert" : undefined}
        >
          {message}
        </p>
        {state === "success" && (
          <a
            className="mt-6 inline-flex min-h-[46px] items-center justify-center rounded-full bg-[#d94b00] px-5 text-[14px] font-semibold text-white transition hover:bg-[#c94300]"
            href="/doctor/settings"
          >
            Return to Settings
          </a>
        )}
        {state === "login-required" && (
          <a
            className="mt-6 inline-flex min-h-[46px] items-center justify-center rounded-full bg-[#d94b00] px-5 text-[14px] font-semibold text-white transition hover:bg-[#c94300]"
            href="/login"
          >
            Go to login
          </a>
        )}
      </section>
    </main>
  );
}
