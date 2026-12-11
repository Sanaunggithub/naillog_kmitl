"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AdminSidebar,
  type AdminNavItem,
} from "@/components/layouts/admin-sidebar";
import {
  assignHospitalAdmin,
  assignSystemAdmin,
  listSystemUsers,
  type SystemAdminUser,
} from "@/features/staff/api/system-users";
import {
  listSystemHospitals,
  type SystemHospital,
} from "@/features/hospitals/api/hospitals";
import { ApiClientError } from "@/lib/api-client";
import InviteAdminModal from "@/features/staff/components/InviteAdminModal";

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

const FILTERS = [
  "All",
  "System admins",
  "Hospital admins",
  "Disabled",
] as const;
type SystemUserFilter = (typeof FILTERS)[number];

const ROLE_LABELS: Record<string, string> = {
  hospital_admin: "Hospital admin",
  doctor: "Doctor",
  hospital_staff: "Hospital staff",
};

function getUserName(user: SystemAdminUser): string {
  return `${user.title ? `${user.title} ` : ""}${user.firstName} ${user.lastName}`.trim();
}

function getUserEmail(user: SystemAdminUser): string {
  return (
    user.emails.find((email) => email.active)?.email ??
    user.emails[0]?.email ??
    "No email address"
  );
}

function getInitials(user: SystemAdminUser): string {
  return `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase();
}

function getHospitalRoles(user: SystemAdminUser): string[] {
  return user.hospitals.map((hospital) => {
    const roles = hospital.roles.map((role) => ROLE_LABELS[role] ?? role);
    return `${hospital.name} · ${roles.length ? roles.join(", ") : "No active roles"}`;
  });
}

function getActiveEmail(user: SystemAdminUser): string | undefined {
  return user.emails.find((email) => email.active)?.email;
}

function getAssignmentError(error: unknown, fallback: string): string {
  if (!(error instanceof ApiClientError)) return fallback;
  if (error.code === "ALREADY_ASSIGNED") {
    return "This user already has the selected admin role.";
  }
  return error.message;
}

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
  const [usersData, setUsersData] = useState<SystemAdminUser[]>([]);
  const [searchMatches, setSearchMatches] = useState<SystemAdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [hospitalOptions, setHospitalOptions] = useState<SystemHospital[]>([]);
  const [hospitalsLoading, setHospitalsLoading] = useState(false);
  const [hospitalsError, setHospitalsError] = useState<string | null>(null);
  const [hospitalReloadKey, setHospitalReloadKey] = useState(0);
  const [assignmentBusyKey, setAssignmentBusyKey] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteSuccess, setInviteSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError(null);
    listSystemUsers()
      .then((users) => {
        if (active) setUsersData(users);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(
          loadError instanceof ApiClientError
            ? loadError.message
            : "Couldn't load users. Please try again.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  useEffect(() => {
    if (!inviteModalOpen) return;

    let active = true;
    setHospitalsLoading(true);
    setHospitalsError(null);
    listSystemHospitals()
      .then((result) => {
        if (active) {
          setHospitalOptions(
            result.items.filter((hospital) => hospital.status === "active"),
          );
        }
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setHospitalsError(
          loadError instanceof ApiClientError
            ? loadError.message
            : "Couldn't load hospitals. Please try again.",
        );
      })
      .finally(() => {
        if (active) setHospitalsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [hospitalReloadKey, inviteModalOpen]);

  useEffect(() => {
    const term = query.trim();
    if (!term) {
      setSearchMatches([]);
      setSearchError(null);
      setSearching(false);
      return;
    }

    let active = true;
    setSearching(true);
    setSearchMatches([]);
    setSearchError(null);
    const timer = window.setTimeout(() => {
      listSystemUsers(term)
        .then((users) => {
          if (active) setSearchMatches(users);
        })
        .catch((searchFailure: unknown) => {
          if (!active) return;
          setSearchError(
            searchFailure instanceof ApiClientError
              ? searchFailure.message
              : "Couldn't search users. Please try again.",
          );
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  async function refreshUsersAfterAssignment() {
    try {
      setUsersData(await listSystemUsers());
    } catch (refreshFailure: unknown) {
      const details =
        refreshFailure instanceof ApiClientError
          ? ` ${refreshFailure.message}`
          : "";
      setInviteError(
        `The role was assigned, but the user list could not be refreshed.${details}`,
      );
    }
  }

  async function handleAssignSystemAdmin(user: SystemAdminUser) {
    const email = getActiveEmail(user);
    if (!email) {
      setInviteError("This user doesn't have an active email address.");
      return;
    }

    setAssignmentBusyKey(`${user.id}:system-admin`);
    setInviteError(null);
    setInviteSuccess(null);
    try {
      await assignSystemAdmin(user.id, email);
      setInviteSuccess(`${getUserName(user)} is now a system admin.`);
      await refreshUsersAfterAssignment();
    } catch (assignmentFailure) {
      setInviteError(
        getAssignmentError(
          assignmentFailure,
          "Couldn't assign the system-admin role. Please try again.",
        ),
      );
    } finally {
      setAssignmentBusyKey(null);
    }
  }

  async function handleAssignHospitalAdmin(
    user: SystemAdminUser,
    hospital: SystemHospital,
  ) {
    const existingMembership = user.hospitals.some(
      (membership) => membership.id === hospital.id,
    );
    const email = existingMembership ? undefined : getActiveEmail(user);
    if (!existingMembership && !email) {
      setInviteError("This user needs an active email address to join this hospital.");
      return;
    }

    setAssignmentBusyKey(`${user.id}:hospital-admin:${hospital.id}`);
    setInviteError(null);
    setInviteSuccess(null);
    try {
      await assignHospitalAdmin(user.id, hospital.id, email);
      setInviteSuccess(
        `${getUserName(user)} is now a hospital admin at ${hospital.nameEn}.`,
      );
      await refreshUsersAfterAssignment();
    } catch (assignmentFailure) {
      setInviteError(
        getAssignmentError(
          assignmentFailure,
          "Couldn't assign the hospital-admin role. Please try again.",
        ),
      );
    } finally {
      setAssignmentBusyKey(null);
    }
  }

  const users = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const localMatches = usersData.filter((user) => {
      const emails = user.emails.map(({ email }) => email);
      const hospitals = getHospitalRoles(user);

      return (
        normalizedQuery.length === 0 ||
        [getUserName(user), ...emails, ...hospitals]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery)
      );
    });
    const mergedUsers = new Map(
      [...localMatches, ...searchMatches].map((user) => [user.id, user]),
    );

    return [...mergedUsers.values()].filter((user) => {
      if (activeFilter === "System admins") return user.systemAdmin;
      if (activeFilter === "Hospital admins") {
        return user.hospitals.some((hospital) =>
          hospital.roles.includes("hospital_admin"),
        );
      }
      if (activeFilter === "Disabled") return user.status === "disabled";
      return true;
    });
  }, [activeFilter, query, searchMatches, usersData]);

  return (
    <div className="flex min-h-screen bg-[#faf8f5] max-md:flex-col">
      <AdminSidebar
        activeHref="/system-admin/users"
        navItems={NAV_ITEMS}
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
            onClick={() => {
              setInviteError(null);
              setInviteSuccess(null);
              setInviteModalOpen(true);
            }}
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
              {loading && (
                <tr>
                  <td className="h-[100px] px-4 text-center text-[12px] text-[#827a74]" colSpan={4}>
                    Loading users...
                  </td>
                </tr>
              )}
              {error && (
                <tr>
                  <td className="h-[100px] px-4 text-center text-[12px] text-[#827a74]" colSpan={4}>
                    <p>{error}</p>
                    <button
                      className="mt-[8px] rounded-[8px] border border-[#e4dfdb] px-[10px] py-[5px] font-semibold text-[#211b17]"
                      onClick={() => setReloadKey((key) => key + 1)}
                      type="button"
                    >
                      Retry
                    </button>
                  </td>
                </tr>
              )}
              {!loading && !error && users.map((user) => {
                const name = getUserName(user);
                const initials = getInitials(user);
                const hospitalRoles = getHospitalRoles(user);
                const avatarIsOrange = initials.charCodeAt(0) % 2 === 0;

                return (
                <tr
                  className="h-[51px] border-b border-[#e5dfdb] last:border-b-0"
                  key={user.id}
                >
                  <td className="px-[12px]">
                    <div className="flex items-center gap-[9px]">
                      <span
                        className={`flex size-[34px] shrink-0 items-center justify-center rounded-full text-[9px] font-semibold ${
                          avatarIsOrange
                            ? "bg-[#ffe6c9] text-[#e47a1d]"
                            : "bg-[#fce8ee] text-[#ec4d89]"
                        }`}
                      >
                        {initials}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-semibold text-[#211b17]">
                          {name}
                        </p>
                        <p className="mt-[2px] truncate text-[9px] text-[#827a74]">
                          {getUserEmail(user)}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-[12px] text-[10.5px] leading-[1.35] text-[#827a74]">
                    {hospitalRoles.length === 0 ? (
                      <>
                        <span className="font-semibold text-[#211b17]">No hospital</span>
                        <span> · platform only</span>
                      </>
                    ) : (
                      hospitalRoles.map((hospital, index) => {
                        const [hospitalName, ...roles] = hospital.split(" · ");
                        return (
                          <p key={hospital}>
                            <span className="font-semibold text-[#211b17]">{hospitalName}</span>
                            <span> · {roles.join(" · ")}</span>
                            {index < hospitalRoles.length - 1 && <br />}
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
                        user.status === "active"
                          ? "bg-[#e3f4e4] text-[#357342]"
                          : "border border-[#e1dbd5] bg-[#f4f1ee] text-[#766e68]"
                      }`}
                    >
                      {user.status === "active" ? "Active" : "Disabled"}
                    </span>
                  </td>
                </tr>
                );
              })}
              {searchError && !error && (
                <tr>
                  <td className="h-[54px] px-4 text-center text-[12px] text-red-700" colSpan={4}>
                    {searchError}
                  </td>
                </tr>
              )}
              {!loading && !error && users.length === 0 && (
                <tr>
                  <td
                    className="h-[100px] px-4 text-center text-[12px] text-[#827a74]"
                    colSpan={4}
                  >
                    {searching ? "Searching users..." : "No users match your search."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
      {inviteModalOpen && (
        <InviteAdminModal
          busyKey={assignmentBusyKey}
          error={inviteError}
          hospitals={hospitalOptions}
          hospitalsError={hospitalsError}
          hospitalsLoading={hospitalsLoading}
          onAssignHospitalAdmin={(user, hospital) =>
            void handleAssignHospitalAdmin(user, hospital)
          }
          onAssignSystemAdmin={(user) => void handleAssignSystemAdmin(user)}
          onClose={() => {
            if (assignmentBusyKey) return;
            setInviteModalOpen(false);
            setInviteError(null);
            setInviteSuccess(null);
          }}
          onRetryHospitals={() => setHospitalReloadKey((key) => key + 1)}
          onRetryUsers={() => {
            setLoading(true);
            setReloadKey((key) => key + 1);
          }}
          success={inviteSuccess}
          users={usersData}
          usersError={error}
          usersLoading={loading}
        />
      )}
    </div>
  );
}
