import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import InvitationsPage from "@/features/invitations/components/InvitationsPage";

const API_BASE_URL =
  process.env.BACKEND_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:3001";

function AccessDenied() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#faf8f5] px-6">
      <section className="max-w-md rounded-2xl border border-[#e5dfdb] bg-white p-8 text-center">
        <h1 className="text-xl font-semibold">Hospital admin access required</h1>
        <p className="mt-3 text-sm">This area is only available to hospital administrators signed in through the hospital admin interface.</p>
        <Link className="mt-6 inline-flex font-semibold text-[#d64c00]" href="/hospital-admin">Go to hospital admin login</Link>
      </section>
    </main>
  );
}

export default async function HospitalInvitationsRoute({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string }>;
}) {
  const token = (await cookies()).get("naillog_access_token")?.value;
  if (!token) redirect("/hospital-admin");

  const response = await fetch(`${API_BASE_URL}/api/v1/auth/me`, {
    headers: { Cookie: `naillog_access_token=${token}` },
    cache: "no-store",
  });
  if (response.status === 401) redirect("/hospital-admin");
  if (response.status === 403) return <AccessDenied />;
  if (!response.ok) {
    throw new Error(`Unable to verify hospital admin access (authentication service returned ${response.status}).`);
  }

  const context: unknown = await response.json();
  if (
    !context || typeof context !== "object" ||
    !("interface" in context) || typeof context.interface !== "string" ||
    !("role" in context) || typeof context.role !== "string"
  ) {
    throw new Error("Authentication service returned an invalid context.");
  }
  if (context.interface !== "hospital_admin_web" || context.role !== "hospital_admin") {
    return <AccessDenied />;
  }
  if (
    !("hospital" in context) || !context.hospital ||
    typeof context.hospital !== "object" ||
    !("name" in context.hospital) || typeof context.hospital.name !== "string" ||
    !("user" in context) || !context.user || typeof context.user !== "object" ||
    !("firstName" in context.user) || typeof context.user.firstName !== "string" ||
    !("lastName" in context.user) || typeof context.user.lastName !== "string"
  ) {
    throw new Error("Authentication service returned an invalid hospital admin context.");
  }

  return (
    <InvitationsPage
      hospitalName={context.hospital.name}
      profileName={`${context.user.firstName} ${context.user.lastName}`}
      profileInitials={`${context.user.firstName.charAt(0)}${context.user.lastName.charAt(0)}`.toUpperCase()}
      initiallyOpen={(await searchParams).invite === "1"}
    />
  );
}
