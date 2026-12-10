"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiPost } from "@/lib/api-client";
import { useSystemAdminAccount } from "@/features/auth/components/SystemAdminSessionProvider";

export type AdminNavIcon =
  | "users"
  | "mail"
  | "patients"
  | "settings"
  | "audit"
  | "hospitals"
  | "roles"
  | "backups";

export type AdminNavItem = {
  label: string;
  href: string;
  icon: AdminNavIcon;
};

type AdminSidebarProps = {
  sectionLabel: string;
  workspaceName: string;
  workspaceAction?: string;
  navItems: AdminNavItem[];
  activeHref: string;
  profileName?: string;
  profileEmail?: string;
  profileInitials?: string;
  footerLinkLabel?: string;
  footerLinkHref?: string;
};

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

export function AdminSidebar({
  sectionLabel,
  workspaceName,
  workspaceAction,
  navItems,
  activeHref,
  profileName = "",
  profileEmail = "",
  profileInitials = "",
  footerLinkLabel,
  footerLinkHref,
}: AdminSidebarProps) {
  const router = useRouter();
  const systemAdminAccount = useSystemAdminAccount();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const displayedName = systemAdminAccount?.displayName ?? profileName;
  const displayedEmail = systemAdminAccount
    ? systemAdminAccount.email
    : profileEmail;
  const displayedInitials = systemAdminAccount?.initials ?? profileInitials;

  async function handleSignOut() {
    if (!systemAdminAccount || isSigningOut) return;

    setIsSigningOut(true);
    setSignOutError(null);
    try {
      await apiPost<{ success: true }>("/auth/logout", {});
      router.replace("/system-admin");
      router.refresh();
    } catch (error) {
      setSignOutError(
        error instanceof Error
          ? error.message
          : "Unable to sign out. Please try again.",
      );
      setIsSigningOut(false);
    }
  }

  return (
    <aside className="flex min-h-screen w-[212px] shrink-0 flex-col bg-[#211a15] px-[14px] py-[18px] text-white max-md:min-h-0 max-md:w-full max-md:px-3 max-md:py-3">
      <Link
        aria-label="Naillog Admin home"
        className="mb-[17px] inline-flex w-fit items-center gap-[10px] px-[5px] text-[16px] font-semibold tracking-[-0.03em] max-md:mb-3"
        href="/"
      >
        <span className="flex size-[29px] items-center justify-center rounded-[9px] bg-[#e76c28]">
          <span className="size-[7px] rounded-full bg-white" />
        </span>
        <span>
          Naillog <span className="font-normal text-[#c5bdb7]">Admin</span>
        </span>
      </Link>

      <div className="mb-[17px] rounded-[12px] bg-[#302923] px-[11px] py-[10px] max-md:mb-3">
        <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-[#c8beb7]">
          {sectionLabel}
        </p>
        <p className="mt-[4px] truncate text-[12px] font-semibold">
          {workspaceName}
        </p>
        {workspaceAction && (
          <button
            className="mt-[5px] text-[11px] font-semibold text-[#f29a6d] transition hover:text-[#ffb28a] focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f29a6d]"
            type="button"
          >
            {workspaceAction} <span aria-hidden="true">⌃</span>
          </button>
        )}
      </div>

      <nav aria-label={`${sectionLabel} navigation`}>
        <ul className="flex flex-col gap-[3px] max-md:flex-row max-md:overflow-x-auto">
          {navItems.map((item) => {
            const isActive = item.href === activeHref;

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
        {footerLinkLabel && footerLinkHref && (
          <Link
            className="inline-flex items-center gap-[8px] px-[6px] text-[11px] font-semibold text-[#f29a6d] hover:text-[#ffb28a]"
            href={footerLinkHref}
          >
            <span aria-hidden="true">⌂</span>
            {footerLinkLabel}
          </Link>
        )}
        <div className="mt-[9px] flex items-center justify-between gap-3 max-md:mt-0 max-md:min-w-0 max-md:flex-1">
          <div className="flex min-w-0 items-center gap-[9px] px-[5px]">
            <span className="flex size-[30px] shrink-0 items-center justify-center rounded-full bg-[#e76c28] text-[10px] font-semibold text-white">
              {displayedInitials}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold">
                {displayedName}
              </p>
              <p className="truncate text-[10px] text-[#aaa19b]">
                {displayedEmail ?? "Email unavailable"}
              </p>
            </div>
          </div>
          {systemAdminAccount ? (
            <button
              className="shrink-0 px-[5px] text-[10px] text-[#c5bdb7] hover:text-white focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f29a6d] disabled:cursor-wait disabled:opacity-60"
              disabled={isSigningOut}
              onClick={handleSignOut}
              type="button"
            >
              {isSigningOut ? "Signing out..." : "Log out"}
            </button>
          ) : (
            <Link
              className="shrink-0 px-[5px] text-[10px] text-[#c5bdb7] hover:text-white"
              href="/"
            >
              Log out
            </Link>
          )}
        </div>
        {signOutError && (
          <p className="mt-2 px-[5px] text-[11px] text-[#f3a18a]" role="alert">
            {signOutError}
          </p>
        )}
      </div>
    </aside>
  );
}
