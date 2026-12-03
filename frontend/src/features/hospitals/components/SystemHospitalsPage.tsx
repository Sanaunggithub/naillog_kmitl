"use client";

import { useMemo, useState } from "react";
import {
  AdminSidebar,
  type AdminNavItem,
} from "@/components/layouts/admin-sidebar";
import { SYSTEM_HOSPITALS } from "@/features/hospitals/data/system-hospitals";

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

function HospitalIcon() {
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
      <path d="M3 21V6l9-3 9 3v15M9 21v-6h6v6M7 9h1M12 9h1M17 9h1M7 13h1M17 13h1" />
    </svg>
  );
}

export default function SystemHospitalsPage() {
  const [query, setQuery] = useState("");
  const [showDeleted, setShowDeleted] = useState(false);

  const hospitals = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return SYSTEM_HOSPITALS.filter((hospital) => {
      const matchesQuery =
        normalizedQuery.length === 0 ||
        `${hospital.name} ${hospital.address} ${hospital.phone}`
          .toLowerCase()
          .includes(normalizedQuery);
      const matchesStatus =
        showDeleted || hospital.status === "Active";

      return matchesQuery && matchesStatus;
    });
  }, [query, showDeleted]);

  return (
    <div className="flex min-h-screen bg-[#faf8f5] max-md:flex-col">
      <AdminSidebar
        activeHref="/system-admin/hospitals"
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
              Hospitals
            </h1>
            <p className="mt-[4px] text-[12px] font-semibold text-[#c75100]">
              {SYSTEM_HOSPITALS.filter((hospital) => hospital.status === "Active").length} active hospitals
            </p>
          </div>
          <button
            className="inline-flex h-[38px] shrink-0 items-center gap-[8px] rounded-[11px] bg-[#c75100] px-[16px] text-[11px] font-semibold text-white transition hover:bg-[#ae4700] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c75100] active:bg-[#963d00]"
            type="button"
          >
            <HospitalIcon />
            <span>New hospital</span>
          </button>
        </header>

        <div className="mt-[16px] flex items-center gap-[13px]">
          <label className="flex h-[35px] w-[306px] max-w-full items-center gap-[9px] rounded-[10px] border border-[#e4dfdb] bg-white px-[12px] focus-within:border-[#c95708] focus-within:ring-2 focus-within:ring-[#c95708]/15">
            <SearchIcon />
            <span className="sr-only">Search hospitals</span>
            <input
              className="min-w-0 flex-1 bg-transparent text-[12px] text-[#211b17] outline-none placeholder:text-[#85807c]"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Hospital name"
              type="search"
              value={query}
            />
          </label>

          <label className="flex cursor-pointer items-center gap-[8px] text-[11px] text-[#5e5752]">
            <input
              checked={showDeleted}
              className="peer sr-only"
              onChange={(event) => setShowDeleted(event.target.checked)}
              type="checkbox"
            />
            <span className="relative h-[20px] w-[34px] rounded-full border border-[#d9d3ce] bg-white transition peer-checked:border-[#c75100] peer-checked:bg-[#c75100] after:absolute after:left-[3px] after:top-[3px] after:size-[12px] after:rounded-full after:bg-[#bcb5af] after:transition peer-checked:after:translate-x-[14px] peer-checked:after:bg-white" />
            Show deleted hospitals
          </label>
        </div>

        <div className="mt-[14px] overflow-x-auto rounded-[13px] border border-[#e5dfdb] bg-white">
          <table className="w-full min-w-[920px] border-collapse text-left">
            <thead>
              <tr className="h-[36px] border-b border-[#e5dfdb] text-[9px] font-semibold uppercase tracking-[0.08em] text-[#756d67]">
                <th className="w-[30%] px-[13px]">Hospital</th>
                <th className="w-[16%] px-[13px]">Phone</th>
                <th className="w-[8%] px-[13px]">Admins</th>
                <th className="w-[8%] px-[13px]">Doctors</th>
                <th className="w-[8%] px-[13px]">Staff</th>
                <th className="w-[8%] px-[13px]">Patients</th>
                <th className="w-[9%] px-[13px]">Status</th>
                <th className="w-[13%] px-[13px] text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {hospitals.map((hospital) => (
                <tr
                  className="h-[58px] border-b border-[#e5dfdb] last:border-b-0"
                  key={hospital.name}
                >
                  <td className="px-[13px]">
                    <p className="text-[11px] font-semibold text-[#211b17]">
                      {hospital.name}
                    </p>
                    <p className="mt-[2px] text-[9px] text-[#827a74]">
                      {hospital.address}
                    </p>
                  </td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">
                    {hospital.phone}
                  </td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">{hospital.admins}</td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">{hospital.doctors}</td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">{hospital.staff}</td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">{hospital.patients}</td>
                  <td className="px-[13px]">
                    <span className="rounded-full bg-[#e3f4e4] px-[9px] py-[3px] text-[9px] font-semibold text-[#357342]">
                      {hospital.status}
                    </span>
                  </td>
                  <td className="px-[13px]">
                    <div className="flex justify-end gap-[5px]">
                      <button
                        className="h-[31px] rounded-[8px] border border-[#e4dfdb] bg-white px-[10px] text-[10px] font-semibold text-[#211b17] transition hover:bg-[#f6f3f0]"
                        type="button"
                      >
                        Edit
                      </button>
                      <button
                        className="h-[31px] rounded-[8px] border border-[#f1c9c2] bg-white px-[10px] text-[10px] font-semibold text-[#c84d3d] transition hover:bg-[#fff5f3]"
                        type="button"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {hospitals.length === 0 && (
                <tr>
                  <td className="h-[100px] px-4 text-center text-[12px] text-[#827a74]" colSpan={8}>
                    No hospitals match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <p className="mt-[11px] text-[9px] text-[#827a74]">
          System admins manage hospitals and their admins only. Patient records are not visible here.
        </p>
      </main>
    </div>
  );
}
