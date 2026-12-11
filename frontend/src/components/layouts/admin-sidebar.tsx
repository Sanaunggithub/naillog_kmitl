"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { apiPost } from "@/lib/api-client";
import { useAdminSession } from "@/components/layouts/admin-session";
import { HOSPITAL_ADMIN_NAV, SYSTEM_ADMIN_NAV, type AdminNavIcon } from "@/components/layouts/admin-nav";

function NavigationIcon({ name }: { name: AdminNavIcon }) {
  const paths: Record<AdminNavIcon, React.ReactNode> = {
    users: (
      <>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      </>
    ),
    mail: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3 7 9 6 9-6" />
      </>
    ),
    patients: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M5 21v-2a7 7 0 0 1 14 0v2" />
      </>
    ),
    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z" />
      </>
    ),
    audit: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    hospitals: (
      <>
        <path d="M3 21V6l9-3 9 3v15" />
        <path d="M9 21v-6h6v6M7 9h1M12 9h1M17 9h1M7 13h1M17 13h1" />
      </>
    ),
    roles: (
      <>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
        <path d="M9 12l2 2 4-4" />
      </>
    ),
    backups: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3 10h18M7 15h4M16 15h1" />
      </>
    ),
  };

  return (
    <svg
      aria-hidden="true"
      className="size-[15px] shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.7"
      viewBox="0 0 24 24"
    >
      {paths[name]}
    </svg>
  );
}

export function AdminSidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const { session, status, clear } = useAdminSession();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const isSystemAdmin = pathname.startsWith("/system-admin");
  const home = isSystemAdmin ? "/system-admin" : "/hospital-admin";
  const sectionLabel = isSystemAdmin ? "System admin" : "Hospital admin";
  const navItems = isSystemAdmin ? SYSTEM_ADMIN_NAV : HOSPITAL_ADMIN_NAV;
  const displayedName = session
    ? [session.user.title, session.user.firstName, session.user.lastName].filter(Boolean).join(" ")
    : "Account";
  const displayedInitials = session
    ? `${session.user.firstName.charAt(0)}${session.user.lastName.charAt(0)}`.toUpperCase()
    : "A";
  const currentRoles = session?.hospitals.find((hospital) => hospital.id === session.hospital?.id)?.roles ?? [];
  const canOpenApp = !isSystemAdmin && currentRoles.some((role) => role === "doctor" || role === "hospital_staff");

  async function handleSignOut() {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      await apiPost<{ success: true }>("/auth/logout", {});
    } catch (error) {
      console.error("Unable to revoke the admin session during logout.", error);
    } finally {
      clear();
      router.replace(home);
      router.refresh();
    }
  }

  return (
    <aside className="flex min-h-screen w-[212px] shrink-0 flex-col bg-[#211a15] px-[14px] py-[18px] text-white max-md:min-h-0 max-md:w-full max-md:px-3 max-md:py-3">
      <div className="mb-[17px] inline-flex w-fit items-center gap-[10px] px-[5px] text-[16px] font-semibold tracking-[-0.03em] max-md:mb-3">
        <span className="flex size-[29px] items-center justify-center rounded-[9px] bg-[#e76c28]">
          <span className="size-[7px] rounded-full bg-white" />
        </span>
        <span>
          Naillog <span className="font-normal text-[#c5bdb7]">Admin</span>
        </span>
      </div>

      <div className="mb-[17px] rounded-[12px] bg-[#302923] px-[11px] py-[10px] max-md:mb-3">
        <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[#c8beb7]">
          {sectionLabel}
        </p>
        {isSystemAdmin ? (
          <p className="mt-[4px] truncate text-[12px] font-semibold">Naillog platform</p>
        ) : status === "loading" ? (
          <div aria-label="Loading hospital" className="mt-[4px] h-3 w-28 animate-pulse rounded bg-[#574b42]" />
        ) : session?.hospital && (
          <p className="mt-[4px] truncate text-[12px] font-semibold">{session.hospital.name}</p>
        )}
        {/* TODO: Connect a real authenticated hospital switcher; /choose-hospital currently uses mock data. */}
        {!isSystemAdmin && (session?.hospitals.length ?? 0) > 1 && (
          <button
            className="mt-[5px] text-[11px] font-semibold text-[#c8beb7]"
            disabled
            title="Hospital switching is not yet available"
            type="button"
          >
            Switch hospital <span aria-hidden="true">⌃</span>
          </button>
        )}
      </div>

      <nav aria-label={`${sectionLabel} navigation`}>
        <ul className="flex flex-col gap-[3px] max-md:flex-row max-md:overflow-x-auto">
          {navItems.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <li className="shrink-0" key={item.href}>
                <Link
                  aria-current={isActive ? "page" : undefined}
                  className={`group flex h-[38px] items-center gap-[11px] rounded-[10px] px-[10px] text-[12px] transition max-md:px-3 ${
                    isActive
                      ? "bg-[#38312b] font-semibold text-white"
                      : "text-[#d1cbc6] hover:bg-[#302923] hover:text-white"
                  }`}
                  href={item.href}
                >
                  <NavigationIcon name={item.icon} />
                  <span>{item.label}</span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="ml-auto size-[6px] rounded-full bg-[#e76c28]"
                    />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="mt-auto border-t border-[#3b332d] pt-[13px] max-md:mt-3 max-md:flex max-md:items-center max-md:justify-between max-md:gap-3 max-md:pt-3">
        {canOpenApp && (
          <Link
            className="inline-flex items-center gap-[8px] px-[6px] text-[11px] font-semibold text-[#f29a6d] hover:text-[#ffb28a]"
            href="/doctor"
          >
            <span aria-hidden="true">⌂</span>
            Open Naillog app as Doctor
          </Link>
        )}
        <div className="mt-[9px] flex items-center justify-between gap-3 max-md:mt-0 max-md:min-w-0 max-md:flex-1">
          {status === "loading" ? (
            <div aria-label="Loading account" role="status" className="flex min-w-0 items-center gap-[9px] px-[5px]">
              <span className="size-[30px] animate-pulse rounded-full bg-[#574b42]" />
              <span className="space-y-1"><span className="block h-2 w-20 animate-pulse rounded bg-[#574b42]" /><span className="block h-2 w-14 animate-pulse rounded bg-[#574b42]" /></span>
            </div>
          ) : <div className="flex min-w-0 items-center gap-[9px] px-[5px]">
            <span className="flex size-[30px] shrink-0 items-center justify-center rounded-full bg-[#e76c28] text-[10px] font-semibold text-white">
              {displayedInitials}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold">
                {displayedName}
              </p>
              <p className="truncate text-[10px] text-[#aaa19b]">
                {sectionLabel}
              </p>
            </div>
          </div>}
            <button
              className="shrink-0 px-[5px] text-[10px] text-[#c5bdb7] hover:text-white focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f29a6d] disabled:cursor-wait disabled:opacity-60"
              disabled={isSigningOut}
              onClick={handleSignOut}
              type="button"
            >
              {isSigningOut ? "Signing out..." : "Log out"}
            </button>
        </div>
      </div>
    </aside>
  );
}
