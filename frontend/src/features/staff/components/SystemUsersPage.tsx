"use client";

import { useMemo, useState } from "react";
import {
  AdminSidebar,
  type AdminNavItem,
} from "@/components/layouts/admin-sidebar";
import {
  SYSTEM_USERS,
  type SystemUserFilter,
} from "@/features/staff/data/system-users";

const NAV_ITEMS: AdminNavItem[] = [
  { label: "Hospitals", href: "/system-admin/hospitals", icon: "hospitals" },
  {
    label: "Users & admin roles",
    href: "/system-admin/users",
    icon: "roles",
  },
  { label: "Invitations", href: "/system-admin/invitations", icon: "mail" },
  { label: "Backups", href: "/system-admin/backups", icon: "backups" },
  { label: "Audit log", href: "/system-admin/audit-log", icon: "audit" },
];

const FILTERS: SystemUserFilter[] = [
  "All",
  "System admins",
  "Hospital admins",
  "Disabled",
];

function SearchIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-[15px] shrink-0 text-[#746d67]"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeWidth="1.7"
      viewBox="0 0 24 24"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-[14px]"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.7"
      viewBox="0 0 24 24"
    >
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </svg>
  );
}

export default function SystemUsersPage() {
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<SystemUserFilter>("All");

  const users = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return SYSTEM_USERS.filter((user) => {
      const matchesQuery =
        normalizedQuery.length === 0 ||
        [user.name, user.email, ...user.hospitals]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery);

      const matchesFilter =
        activeFilter === "All" ||
        (activeFilter === "System admins" && user.systemAdmin) ||
        (activeFilter === "Hospital admins" &&
          user.hospitals.some((item) => item.includes("Hospital admin"))) ||
        (activeFilter === "Disabled" && user.status === "Disabled");

      return matchesQuery && matchesFilter;
    });
  }, [activeFilter, query]);

  return (
    <div className="flex min-h-screen bg-[#faf8f5] max-md:flex-col">
      <AdminSidebar
        activeHref="/system-admin/users"
        navItems={NAV_ITEMS}
        profileEmail="thanawat@naillog.app"
        profileInitials="TK"
        profileName="Thanawat Klaisi"
        sectionLabel="System admin"
        workspaceName="Naillog platform"
      />

      <main className="min-w-0 flex-1 px-[26px] pb-10 pt-[27px] max-md:px-4 max-md:pt-5">
        <header className="flex items-start justify-between gap-5">
          <div>
            <h1 className="text-[22px] font-semibold leading-[1.2] tracking-[-0.025em] text-[#211b17]">
              Users &amp; admin roles
            </h1>
            <p className="mt-[3px] text-[12px] text-[#716a65]">
              All Naillog accounts · assign system admin and Hospital admin roles
            </p>
          </div>
          <button
            className="inline-flex h-[38px] shrink-0 items-center gap-[8px] rounded-[11px] bg-[#c75100] px-[16px] text-[11px] font-semibold text-white transition hover:bg-[#ae4700] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c75100] active:bg-[#963d00]"
            type="button"
          >
            <MailIcon />
            <span>Invite admin</span>
          </button>
        </header>

        <div className="mt-[14px] flex items-center gap-[12px] max-sm:flex-wrap">
          <label className="flex h-[35px] w-[342px] max-w-full items-center gap-[9px] rounded-[10px] border border-[#e4dfdb] bg-white px-[12px] focus-within:border-[#c95708] focus-within:ring-2 focus-within:ring-[#c95708]/15">
            <SearchIcon />
            <span className="sr-only">Search users</span>
            <input
              className="min-w-0 flex-1 bg-transparent text-[12px] text-[#211b17] outline-none placeholder:text-[#85807c]"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Name, email, ID / passport or license no."
              type="search"
              value={query}
            />
          </label>

          <div aria-label="Filter users" className="flex gap-[5px] max-sm:order-3 max-sm:w-full">
            {FILTERS.map((filter) => {
              const isActive = filter === activeFilter;

              return (
                <button
                  aria-pressed={isActive}
                  className={`h-[30px] rounded-full border px-[13px] text-[10px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] ${
                    isActive
                      ? "border-[#211b17] bg-[#211b17] text-white"
                      : "border-[#e4dfdb] bg-white text-[#5e5752] hover:border-[#c8bfb8] hover:bg-[#fdfcfa]"
                  }`}
                  key={filter}
                  onClick={() => setActiveFilter(filter)}
                  type="button"
                >
                  {filter}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-[15px] overflow-x-auto rounded-[13px] border border-[#e5dfdb] bg-white">
          <table className="w-full table-fixed border-collapse text-left">
            <colgroup>
              <col className="w-[29%]" />
              <col className="w-[43%]" />
              <col className="w-[15%]" />
              <col className="w-[13%]" />
            </colgroup>
            <thead>
              <tr className="h-[33px] border-b border-[#e5dfdb] text-[9px] font-semibold uppercase tracking-[0.08em] text-[#756d67]">
                <th className="px-[12px]">Name</th>
                <th className="px-[12px]">Hospitals and roles</th>
                <th className="px-[12px]">System admin</th>
                <th className="px-[12px]">Status</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr
                  className="h-[51px] border-b border-[#e5dfdb] last:border-b-0"
                  key={user.email}
                >
                  <td className="px-[12px]">
                    <div className="flex items-center gap-[9px]">
                      <span
                        className={`flex size-[34px] shrink-0 items-center justify-center rounded-full text-[9px] font-semibold ${
                          user.avatarColor === "orange"
                            ? "bg-[#ffe6c9] text-[#e47a1d]"
                            : "bg-[#fce8ee] text-[#ec4d89]"
                        }`}
                      >
                        {user.initials}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-semibold text-[#211b17]">
                          {user.name}
                        </p>
                        <p className="mt-[2px] truncate text-[9px] text-[#827a74]">
                          {user.email}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-[12px] text-[10.5px] leading-[1.35] text-[#827a74]">
                    {user.hospitals.length === 0 ? (
                      <>
                        <span className="font-semibold text-[#211b17]">No hospital</span>
                        <span> · platform only</span>
                      </>
                    ) : (
                      user.hospitals.map((hospital, index) => {
                        const separatorIndex = hospital.indexOf(" · ");
                        const hospitalName = hospital.slice(0, separatorIndex);
                        const role = hospital.slice(separatorIndex + 3);

                        return (
                          <p key={hospital}>
                            <span className="font-semibold text-[#211b17]">{hospitalName}</span>
                            <span> · {role}</span>
                            {index < user.hospitals.length - 1 && <br />}
                          </p>
                        );
                      })
                    )}
                  </td>
                  <td className="px-[12px]">
                    {user.systemAdmin ? (
                      <span className="rounded-full bg-[#e6effd] px-[9px] py-[4px] text-[9px] font-semibold text-[#3977b8]">
                        System admin
                      </span>
                    ) : null}
                  </td>
                  <td className="px-[12px]">
                    <span
                      className={`rounded-full px-[9px] py-[4px] text-[9px] font-semibold ${
                        user.status === "Active"
                          ? "bg-[#e3f4e4] text-[#357342]"
                          : "border border-[#e1dbd5] bg-[#f4f1ee] text-[#766e68]"
                      }`}
                    >
                      {user.status}
                    </span>
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td
                    className="h-[100px] px-4 text-center text-[12px] text-[#827a74]"
                    colSpan={4}
                  >
                    No users match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
