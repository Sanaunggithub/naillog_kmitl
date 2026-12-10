import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { SystemAdminSessionProvider } from "@/features/auth/components/SystemAdminSessionProvider";

const API_BASE_URL =
  process.env.BACKEND_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:3001";

interface AuthContextResponse {
  interface: string;
  role: string;
  user: {
    firstName: string;
    lastName: string;
    title: string | null;
    email: string | null;
  };
}

function isAuthContextResponse(value: unknown): value is AuthContextResponse {
  return (
    typeof value === "object" &&
    value !== null &&
    "interface" in value &&
    typeof value.interface === "string" &&
    "role" in value &&
    typeof value.role === "string" &&
    "user" in value &&
    typeof value.user === "object" &&
    value.user !== null &&
    "firstName" in value.user &&
    typeof value.user.firstName === "string" &&
    "lastName" in value.user &&
    typeof value.user.lastName === "string" &&
    "title" in value.user &&
    (typeof value.user.title === "string" || value.user.title === null) &&
    "email" in value.user &&
    (typeof value.user.email === "string" || value.user.email === null)
  );
}

function AccessDenied() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#faf8f5] px-6">
      <section className="max-w-md rounded-2xl border border-[#e5dfdb] bg-white p-8 text-center">
        <h1 className="text-xl font-semibold text-[#211b17]">
          System admin access required
        </h1>
        <p className="mt-3 text-sm leading-6 text-[#716a65]">
          This area is only available to users signed in through the system
          administrator interface.
        </p>
        <Link
          className="mt-6 inline-flex font-semibold text-[#d64c00] hover:text-[#ae3e00]"
          href="/system-admin"
        >
          Go to system admin login
        </Link>
      </section>
    </main>
  );
}

export default async function SystemAdminAuthorizationLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const accessToken = (await cookies()).get("naillog_access_token")?.value;

  if (!accessToken) {
    redirect("/system-admin");
  }

  const response = await fetch(`${API_BASE_URL}/api/v1/auth/me`, {
    headers: {
      Cookie: `naillog_access_token=${accessToken}`,
    },
    cache: "no-store",
  });

  if (response.status === 401) {
    redirect("/system-admin");
  }

  if (!response.ok) {
    throw new Error(
      `Unable to verify system admin access (authentication service returned ${response.status}).`,
    );
  }

  const authContext: unknown = await response.json();

  if (!isAuthContextResponse(authContext)) {
    throw new Error("Authentication service returned an invalid context.");
  }

  if (
    authContext.interface !== "system_admin_web" ||
    authContext.role !== "system_admin"
  ) {
    return <AccessDenied />;
  }

  const displayName = [
    authContext.user.title,
    authContext.user.firstName,
    authContext.user.lastName,
  ]
    .filter((part): part is string => Boolean(part))
    .join(" ");
  const initials =
    `${authContext.user.firstName.charAt(0)}${authContext.user.lastName.charAt(0)}`.toUpperCase();

  return (
    <SystemAdminSessionProvider
      account={{
        displayName,
        email: authContext.user.email,
        initials,
      }}
    >
      {children}
    </SystemAdminSessionProvider>
  );
}
