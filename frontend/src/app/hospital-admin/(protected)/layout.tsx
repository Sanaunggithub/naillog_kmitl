import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import {
  HospitalAdminSessionProvider,
  type HospitalAdminAccount,
} from "@/features/auth/components/HospitalAdminSessionProvider";

const API_BASE_URL =
  process.env.BACKEND_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:3001";

interface AuthContextResponse {
  interface: string;
  role: string;
  user?: {
    firstName?: unknown;
    lastName?: unknown;
    title?: unknown;
  } | null;
  hospital?: { name?: unknown } | null;
}

function toAccount(context: AuthContextResponse): HospitalAdminAccount {
  const firstName =
    typeof context.user?.firstName === "string" ? context.user.firstName : "";
  const lastName =
    typeof context.user?.lastName === "string" ? context.user.lastName : "";
  const title =
    typeof context.user?.title === "string" ? context.user.title : "";
  return {
    displayName: [title, firstName, lastName].filter(Boolean).join(" "),
    initials: `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase(),
    hospitalName:
      typeof context.hospital?.name === "string" ? context.hospital.name : null,
  };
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
          Hospital admin access required
        </h1>
        <p className="mt-3 text-sm leading-6 text-[#716a65]">
          This area is only available to users signed in to the hospital admin
          portal with an active hospital admin role.
        </p>
        <Link
          className="mt-6 inline-flex font-semibold text-[#d64c00] hover:text-[#ae3e00]"
          href="/hospital-admin"
        >
          Go to login
        </Link>
      </section>
    </main>
  );
}

export default async function HospitalAdminProtectedLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const accessToken = (await cookies()).get("naillog_access_token")?.value;

  if (!accessToken) {
    redirect("/hospital-admin");
  }

  const response = await fetch(`${API_BASE_URL}/api/v1/auth/me`, {
    headers: {
      Cookie: `naillog_access_token=${accessToken}`,
    },
    cache: "no-store",
  });

  if (response.status === 401) {
    redirect("/hospital-admin");
  }

  if (!response.ok) {
    throw new Error(
      `Unable to verify hospital admin access (authentication service returned ${response.status}).`,
    );
  }

  const authContext: unknown = await response.json();

  if (!isAuthContextResponse(authContext)) {
    throw new Error("Authentication service returned an invalid context.");
  }

  if (
    authContext.interface !== "hospital_admin_web" ||
    authContext.role !== "hospital_admin"
  ) {
    return <AccessDenied />;
  }

  return (
    <HospitalAdminSessionProvider account={toAccount(authContext)}>
      {children}
    </HospitalAdminSessionProvider>
  );
}
