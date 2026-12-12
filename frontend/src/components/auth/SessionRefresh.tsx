"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { refreshSession } from "@/lib/session-refresh";

const RETRY_GUARD_KEY = "naillog:session-refresh-reload";
// If the page asks again this soon after a successful refresh, the new cookie
// did not help (for example the role was removed); stop and go to login.
const RETRY_GUARD_MS = 10_000;

function readGuard(): number {
  try {
    return Number(window.sessionStorage.getItem(RETRY_GUARD_KEY)) || 0;
  } catch {
    return 0;
  }
}

function writeGuard(value: number | null): void {
  try {
    if (value === null) window.sessionStorage.removeItem(RETRY_GUARD_KEY);
    else window.sessionStorage.setItem(RETRY_GUARD_KEY, String(value));
  } catch {
    // Without storage the loop guard is skipped; the refresh still runs.
  }
}

/**
 * Rendered by protected server pages when the 15-minute access cookie is
 * missing or rejected. Renews it from the session (FR-SES-01) and reloads the
 * page, or sends the user to the login page when the session has ended.
 */
export default function SessionRefresh({ loginPath }: { loginPath: string }) {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;

    if (Date.now() - readGuard() < RETRY_GUARD_MS) {
      writeGuard(null);
      router.replace(loginPath);
      return;
    }

    void refreshSession().then((ok) => {
      if (cancelled) return;
      if (ok) {
        writeGuard(Date.now());
        router.refresh();
      } else {
        router.replace(loginPath);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [loginPath, router]);

  return (
    <main
      aria-busy="true"
      className="flex min-h-screen items-center justify-center bg-[#faf8f5] px-6 text-sm text-[#716a65]"
    >
      Checking your session…
    </main>
  );
}
