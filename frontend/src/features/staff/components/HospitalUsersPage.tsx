"use client";

import { useMemo, useState } from "react";
import {
  AdminSidebar,
  type AdminNavItem,
} from "@/components/layouts/admin-sidebar";
import {
  HOSPITAL_USERS,
  type HospitalUserRole,
} from "@/features/staff/data/hospital-users";
import InviteUserModal from "@/features/staff/components/InviteUserModal";

const NAV_ITEMS: AdminNavItem[] = [
  { label: "Users", href: "/hospital-admin/users", icon: "users" },
  { label: "Invitations", href: "/hospital-admin/invitations", icon: "mail" },
  { label: "Patients", href: "/hospital-admin/patients", icon: "patients" },
  {
    label: "Hospital settings",
    href: "/hospital-admin/settings",
    icon: "settings",
  },
  { label: "Audit log", href: "/hospital-admin/audit-log", icon: "audit" },
];

const FILTERS = ["All", "Doctors", "Staff", "Hospital admins"] as const;
type UserFilter = (typeof FILTERS)[number];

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

function InviteIcon() {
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

function matchesFilter(roles: HospitalUserRole[], filter: UserFilter) {
  if (filter === "All") return true;
  if (filter === "Doctors") return roles.includes("Doctor");
  if (filter === "Staff") return roles.includes("Hospital staff");
  return roles.includes("Hospital admin");
}

export default function HospitalUsersPage() {
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<UserFilter>("All");
  const [inviteOpen, setInviteOpen] = useState(false);

  const users = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return HOSPITAL_USERS.filter((user) => {
      const matchesQuery =
        normalizedQuery.length === 0 ||
        [user.name, user.email, ...user.roles]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery);

      return matchesQuery && matchesFilter(user.roles, activeFilter);
    });
  }, [activeFilter, query]);

  return (
    <div className="flex min-h-screen bg-[#faf8f5] max-md:flex-col">
      <AdminSidebar
        activeHref="/hospital-admin/users"
        footerLinkHref="/doctor"
        footerLinkLabel="Open Naillog app as Doctor"
        navItems={NAV_ITEMS}
        profileEmail="peerada.s@bangkokskin.co.th"
        profileInitials="PS"
        profileName="Dr. Peerada Sermswan"
        sectionLabel="Hospital admin"
        workspaceAction="Switch hospital"
        workspaceName="Bangkok Skin Hospital"
      />

      <main className="min-w-0 flex-1 px-[26px] pb-10 pt-[23px] max-md:px-4 max-md:pt-5">
        <header className="flex items-start justify-between gap-5">
          <div>
            <h1 className="text-[22px] font-semibold leading-[1.2] tracking-[-0.025em] text-[#211b17]">
              Users
            </h1>
            <p className="mt-[4px] text-[12px] text-[#716a65]">
              Doctors, staff and admins at Bangkok Skin Hospital ·{" "}
              {HOSPITAL_USERS.length} users
            </p>
          </div>
          <button
            className="inline-flex h-[38px] shrink-0 items-center gap-[8px] rounded-[11px] bg-[#c75100] px-[16px] text-[11px] font-semibold text-white transition hover:bg-[#ae4700] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c75100] active:bg-[#963d00] max-sm:px-3"
            onClick={() => setInviteOpen(true)}
            type="button"
          >
            <InviteIcon />
            <span className="max-sm:hidden">Invite user</span>
            <span className="sm:hidden">Invite</span>
          </button>
        </header>

        <section aria-label="Filter users" className="mt-[17px]">
          <div className="flex flex-wrap items-center gap-[7px]">
            <label className="flex h-[35px] w-[282px] max-w-full items-center gap-[9px] rounded-[10px] border border-[#e4dfdb] bg-white px-[12px] focus-within:border-[#c95708] focus-within:ring-2 focus-within:ring-[#c95708]/15">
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

            <div aria-label="Filter by role" className="flex flex-wrap gap-[6px]">
              {FILTERS.map((filter) => {
                const isActive = filter === activeFilter;

                return (
                  <button
                    aria-pressed={isActive}
                    className={`h-[31px] rounded-full border px-[13px] text-[11px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] ${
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

            <p className="ml-auto text-[11px] text-[#89827d] max-sm:ml-0 max-sm:w-full max-sm:text-right">
              2 pending invitations
            </p>
          </div>
        </section>

        <div className="mt-[15px] overflow-x-auto rounded-[13px] border border-[#e5dfdb] bg-white">
          <table className="w-full min-w-[835px] border-collapse text-left">
            <thead>
              <tr className="h-[35px] border-b border-[#e5dfdb] text-[9px] font-semibold uppercase tracking-[0.08em] text-[#756d67]">
                <th className="w-[27%] px-[13px]">Name</th>
                <th className="w-[25%] px-[13px]">Email at this hospital</th>
                <th className="w-[21%] px-[13px]">Roles here</th>
                <th className="w-[9%] px-[13px]">Status</th>
                <th className="w-[18%] px-[13px]">Last login</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr
                  className="h-[53px] border-b border-[#e5dfdb] last:border-b-0"
                  key={user.email}
                >
                  <td className="px-[13px]">
                    <div className="flex items-center gap-[9px]">
                      <span className="flex size-[29px] shrink-0 items-center justify-center rounded-full bg-[#fbebe2] text-[9px] font-semibold text-[#c75100]">
                        {user.initials}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-semibold text-[#211b17]">
                          {user.name}
                        </p>
                        <p className="mt-[2px] truncate text-[10px] text-[#827a74]">
                          {user.affiliation}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">
                    {user.email}
                  </td>
                  <td className="px-[13px]">
                    <div className="flex flex-wrap gap-[4px]">
                      {user.roles.map((role) => (
                        <span
                          className={`rounded-full px-[8px] py-[3px] text-[9px] font-semibold ${
                            role === "Hospital admin"
                              ? "bg-[#e6f0ff] text-[#2863b5]"
                              : "bg-[#fbebe2] text-[#c75100]"
                          }`}
                          key={role}
                        >
                          {role}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-[13px]">
                    <span className="rounded-full bg-[#e3f4e4] px-[9px] py-[3px] text-[9px] font-semibold text-[#357342]">
                      {user.status}
                    </span>
                  </td>
                  <td className="px-[13px] text-[11px] text-[#827a74]">
                    {user.lastLogin}
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td
                    className="h-[100px] px-4 text-center text-[12px] text-[#827a74]"
                    colSpan={5}
                  >
                    No users match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </main>

      <InviteUserModal
        hospitalName="Bangkok Skin Hospital"
        onClose={() => setInviteOpen(false)}
        open={inviteOpen}
      />
    </div>
  );
}
