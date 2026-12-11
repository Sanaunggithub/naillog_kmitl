"use client";

import { useEffect, useMemo, useState } from "react";
import type { SystemAdminUser } from "@/features/staff/api/system-users";
import type { SystemHospital } from "@/features/hospitals/api/hospitals";

type InviteAdminModalProps = {
  users: SystemAdminUser[];
  hospitals: SystemHospital[];
  usersLoading: boolean;
  hospitalsLoading: boolean;
  usersError: string | null;
  hospitalsError: string | null;
  error: string | null;
  success: string | null;
  busyKey: string | null;
  onClose: () => void;
  onRetryUsers: () => void;
  onRetryHospitals: () => void;
  onAssignSystemAdmin: (user: SystemAdminUser) => void;
  onAssignHospitalAdmin: (
    user: SystemAdminUser,
    hospital: SystemHospital,
  ) => void;
};

function getName(user: SystemAdminUser): string {
  return `${user.title ? `${user.title} ` : ""}${user.firstName} ${user.lastName}`.trim();
}

function getEmail(user: SystemAdminUser): string {
  return (
    user.emails.find((email) => email.active)?.email ??
    user.emails[0]?.email ??
    "No email address"
  );
}

export default function InviteAdminModal({
  users,
  hospitals,
  usersLoading,
  hospitalsLoading,
  usersError,
  hospitalsError,
  error,
  success,
  busyKey,
  onClose,
  onRetryUsers,
  onRetryHospitals,
  onAssignSystemAdmin,
  onAssignHospitalAdmin,
}: InviteAdminModalProps) {
  const [query, setQuery] = useState("");
  const [selectedHospitalId, setSelectedHospitalId] = useState("");
  const selectedHospital =
    hospitals.find((hospital) => hospital.id === selectedHospitalId) ??
    hospitals[0] ??
    null;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && busyKey === null) onClose();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [busyKey, onClose]);

  const activeUsers = useMemo(() => {
    const term = query.trim().toLowerCase();
    return users
      .filter((user) => user.status === "active")
      .filter((user) => {
        if (!term) return true;
        const searchable = [
          getName(user),
          ...user.emails.map(({ email }) => email),
        ]
          .join(" ")
          .toLowerCase();
        return searchable.includes(term);
      });
  }, [query, users]);

  return (
    <div
      aria-describedby="invite-admin-description"
      aria-labelledby="invite-admin-title"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#211b17]/45 px-4 py-6"
      role="dialog"
    >
      <button
        aria-label="Close invite admin dialog"
        className="absolute inset-0 cursor-default"
        disabled={busyKey !== null}
        onClick={onClose}
        type="button"
      />

      <section className="relative z-10 flex max-h-[calc(100vh-48px)] w-full max-w-[920px] flex-col overflow-hidden rounded-[17px] bg-white shadow-[0_20px_45px_rgba(33,27,23,0.22)]">
        <header className="flex items-start justify-between gap-5 border-b border-[#e5dfdb] px-[24px] py-[20px]">
          <div>
            <h2
              className="text-[17px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#211b17]"
              id="invite-admin-title"
            >
              Invite admin
            </h2>
            <p
              className="mt-[4px] text-[11px] leading-[1.45] text-[#827a74]"
              id="invite-admin-description"
            >
              Select an existing active user and assign system-wide or hospital admin access.
            </p>
          </div>
          <button
            aria-label="Close"
            className="flex size-[28px] shrink-0 items-center justify-center rounded-full border border-[#e5dfdb] text-[17px] leading-none text-[#756d67] transition hover:bg-[#f7f4f1] hover:text-[#211b17]"
            disabled={busyKey !== null}
            onClick={onClose}
            type="button"
          >
            <span aria-hidden="true" className="-mt-[2px]">×</span>
          </button>
        </header>

        <div className="flex flex-wrap items-end justify-between gap-[12px] px-[24px] py-[14px]">
          <label className="block w-[300px] max-w-full">
            <span className="mb-[6px] block text-[10px] font-semibold text-[#625b56]">
              Search users
            </span>
            <input
              className="h-[36px] w-full rounded-[9px] border border-[#e4dfdb] bg-white px-[11px] text-[11px] text-[#211b17] outline-none focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Name or email"
              type="search"
              value={query}
            />
          </label>

          <label className="block w-[300px] max-w-full">
            <span className="mb-[6px] block text-[10px] font-semibold text-[#625b56]">
              Hospital for hospital-admin role
            </span>
            <select
              className="h-[36px] w-full rounded-[9px] border border-[#e4dfdb] bg-white px-[11px] text-[11px] text-[#211b17] outline-none focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15"
              disabled={hospitalsLoading || Boolean(hospitalsError) || hospitals.length === 0}
              onChange={(event) => setSelectedHospitalId(event.target.value)}
              value={selectedHospital?.id ?? ""}
            >
              {hospitals.length === 0 && (
                <option value="">
                  {hospitalsLoading
                    ? "Loading hospitals..."
                    : hospitalsError
                      ? "Unable to load hospitals"
                      : "No active hospitals"}
                </option>
              )}
              {hospitals.map((hospital) => (
                <option key={hospital.id} value={hospital.id}>
                  {hospital.nameEn}
                </option>
              ))}
            </select>
          </label>
        </div>

        {(usersError || error || success) && (
          <div className="px-[24px] pb-[10px]">
            {usersError && (
              <div className="flex items-center justify-between gap-3 text-[11px] text-red-700">
                <p role="alert">{usersError}</p>
                <button
                  className="shrink-0 rounded-[8px] border border-[#e4dfdb] px-[10px] py-[5px] font-semibold text-[#211b17]"
                  onClick={onRetryUsers}
                  type="button"
                >
                  Retry
                </button>
              </div>
            )}
            {hospitalsError && (
              <div className="flex items-center justify-between gap-3 px-[24px] pb-[10px] text-[11px] text-red-700">
                <p role="alert">{hospitalsError}</p>
                <button
                  className="shrink-0 rounded-[8px] border border-[#e4dfdb] px-[10px] py-[5px] font-semibold text-[#211b17]"
                  onClick={onRetryHospitals}
                  type="button"
                >
                  Retry
                </button>
              </div>
            )}
            {error && <p className="text-[11px] text-red-700" role="alert">{error}</p>}
            {success && <p className="text-[11px] text-[#357342]" role="status">{success}</p>}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto border-t border-[#e5dfdb]">
          <table className="w-full min-w-[700px] border-collapse text-left">
            <thead className="sticky top-0 bg-[#faf8f5]">
              <tr className="h-[34px] border-b border-[#e5dfdb] text-[9px] font-semibold uppercase tracking-[0.08em] text-[#756d67]">
                <th className="w-[36%] px-[16px]">User</th>
                <th className="w-[24%] px-[12px]">System admin</th>
                <th className="w-[40%] px-[12px]">
                  Hospital admin{selectedHospital ? ` · ${selectedHospital.nameEn}` : ""}
                </th>
              </tr>
            </thead>
            <tbody>
              {usersLoading && (
                <tr>
                  <td className="h-[90px] px-4 text-center text-[12px] text-[#827a74]" colSpan={3}>
                    Loading users...
                  </td>
                </tr>
              )}
              {!usersLoading && !usersError && activeUsers.map((user) => {
                const email = getEmail(user);
                const activeEmail = user.emails.find(({ active }) => active)?.email;
                const existingMembership = selectedHospital
                  ? user.hospitals.find(
                      (hospital) => hospital.id === selectedHospital.id,
                    )
                  : undefined;
                const hasHospitalAdmin = Boolean(
                  existingMembership?.status === "active" &&
                    existingMembership.membershipStatus === "active" &&
                    existingMembership.roles.includes("hospital_admin"),
                );
                const systemKey = `${user.id}:system-admin`;
                const hospitalKey = `${user.id}:hospital-admin:${selectedHospital?.id ?? ""}`;
                const cannotAssignHospital =
                  !selectedHospital || (!existingMembership && !activeEmail);

                return (
                  <tr
                    className="h-[57px] border-b border-[#e5dfdb] last:border-b-0"
                    key={user.id}
                  >
                    <td className="px-[16px]">
                      <p className="text-[11px] font-semibold text-[#211b17]">
                        {getName(user)}
                      </p>
                      <p className="mt-[2px] text-[9px] text-[#827a74]">{email}</p>
                    </td>
                    <td className="px-[12px]">
                      {user.systemAdmin ? (
                        <span className="rounded-full bg-[#e6effd] px-[9px] py-[4px] text-[9px] font-semibold text-[#3977b8]">
                          Already assigned
                        </span>
                      ) : (
                        <button
                          aria-label={`Assign system-admin role to ${getName(user)}`}
                          className="h-[30px] rounded-[8px] bg-[#c75100] px-[10px] text-[10px] font-semibold text-white transition hover:bg-[#ae4700] disabled:cursor-not-allowed disabled:opacity-50"
                          disabled={!activeEmail || busyKey !== null}
                          onClick={() => onAssignSystemAdmin(user)}
                          type="button"
                        >
                          {busyKey === systemKey ? "Assigning..." : "Assign role"}
                        </button>
                      )}
                    </td>
                    <td className="px-[12px]">
                      {hasHospitalAdmin ? (
                        <span className="rounded-full bg-[#e6effd] px-[9px] py-[4px] text-[9px] font-semibold text-[#3977b8]">
                          Already assigned
                        </span>
                      ) : (
                        <button
                          aria-label={`Assign hospital-admin role to ${getName(user)}`}
                          className="h-[30px] rounded-[8px] border border-[#e4dfdb] bg-white px-[10px] text-[10px] font-semibold text-[#211b17] transition hover:bg-[#f6f3f0] disabled:cursor-not-allowed disabled:opacity-50"
                          disabled={cannotAssignHospital || busyKey !== null}
                          onClick={() => {
                            if (selectedHospital) {
                              onAssignHospitalAdmin(user, selectedHospital);
                            }
                          }}
                          type="button"
                        >
                          {busyKey === hospitalKey ? "Assigning..." : "Assign role"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!usersLoading && !usersError && activeUsers.length === 0 && (
                <tr>
                  <td className="h-[90px] px-4 text-center text-[12px] text-[#827a74]" colSpan={3}>
                    No active users match your search.
                  </td>
                </tr>
              )}
              {usersError && !usersLoading && (
                <tr>
                  <td className="h-[90px] px-4 text-center text-[12px] text-[#827a74]" colSpan={3}>
                    User list is unavailable.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <footer className="flex justify-end border-t border-[#e5dfdb] px-[24px] py-[14px]">
          <button
            className="h-[36px] rounded-[9px] border border-[#e4dfdb] bg-white px-[14px] text-[11px] font-semibold text-[#211b17] transition hover:bg-[#f7f4f1]"
            disabled={busyKey !== null}
            onClick={onClose}
            type="button"
          >
            Close
          </button>
        </footer>
      </section>
    </div>
  );
}
