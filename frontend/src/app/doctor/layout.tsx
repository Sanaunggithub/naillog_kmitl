import Link from "next/link";
import { cookies } from "next/headers";
import SessionRefresh from "@/components/auth/SessionRefresh";
import type { ReactNode } from "react";

const API_BASE_URL =
  process.env.BACKEND_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:3001";

interface AuthContextResponse {
  interface: string;
  role: string;
}

function isAuthContextResponse(value: unknown): value is AuthContextResponse {
  return (
    typeof value === "object" &&
    value !== null &&
    "interface" in value &&
    typeof value.interface === "string" &&
    "role" in value &&
    typeof value.role === "string"
  );
}

function AccessDenied() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#faf8f5] px-6">
      <section className="max-w-md rounded-2xl border border-[#e5dfdb] bg-white p-8 text-center">
        <h1 className="text-xl font-semibold text-[#211b17]">
          Doctor access required
        </h1>
        <p className="mt-3 text-sm leading-6 text-[#716a65]">
          This area is only available to users signed in to the clinical app
          with the doctor role.
        </p>
        <Link
          className="mt-6 inline-flex font-semibold text-[#d64c00] hover:text-[#ae3e00]"
          href="/login"
        >
          Go to login
        </Link>
      </section>
    </main>
  );
}

export default async function DoctorLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const accessToken = (await cookies()).get("naillog_access_token")?.value;

  if (!accessToken) {
    return <SessionRefresh loginPath="/login" />;
  }

  const response = await fetch(`${API_BASE_URL}/api/v1/auth/me`, {
    headers: {
      Cookie: `naillog_access_token=${accessToken}`,
    },
    cache: "no-store",
  });

  if (response.status === 401) {
    return <SessionRefresh loginPath="/login" />;
  }

  if (!response.ok) {
    throw new Error(
      `Unable to verify doctor access (authentication service returned ${response.status}).`,
    );
  }

  const authContext: unknown = await response.json();

  if (!isAuthContextResponse(authContext)) {
    throw new Error("Authentication service returned an invalid context.");
  }

  if (
    authContext.interface !== "app" ||
    (authContext.role !== "doctor" && authContext.role !== "hospital_staff")
  ) {
    return <AccessDenied />;
  }

  return children;
}
