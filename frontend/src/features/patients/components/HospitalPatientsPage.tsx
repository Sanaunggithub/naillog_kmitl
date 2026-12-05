"use client";

import { useMemo, useState } from "react";
import {
  AdminSidebar,
  type AdminNavItem,
} from "@/components/layouts/admin-sidebar";
import { HOSPITAL_PATIENTS } from "@/features/patients/data/hospital-patients";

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

type PatientTab = "patients" | "recently-deleted";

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

function AddPatientIcon() {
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
      <circle cx="9" cy="8" r="4" />
      <path d="M3 21v-2a6 6 0 0 1 12 0v2M19 8v6M16 11h6" />
    </svg>
  );
}

const deletedCount = HOSPITAL_PATIENTS.filter(
  (patient) => patient.status === "Deleted",
).length;

export default function HospitalPatientsPage() {
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<PatientTab>("patients");
  const [showDeleted, setShowDeleted] = useState(false);

  const patients = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return HOSPITAL_PATIENTS.filter((patient) => {
      const matchesQuery =
        normalizedQuery.length === 0 ||
        `${patient.hn} ${patient.name}`.toLowerCase().includes(normalizedQuery);
      const matchesTab =
        activeTab === "recently-deleted"
          ? patient.status === "Deleted"
          : showDeleted || patient.status === "Active";

      return matchesQuery && matchesTab;
    });
  }, [activeTab, query, showDeleted]);

  return (
    <div className="flex min-h-screen bg-[#faf8f5] max-md:flex-col">
      <AdminSidebar
        activeHref="/hospital-admin/patients"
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

      <main className="min-w-0 flex-1 px-[26px] pb-10 pt-[27px] max-md:px-4 max-md:pt-5">
        <header className="flex items-start justify-between gap-5">
          <div>
            <h1 className="text-[22px] font-semibold leading-[1.2] tracking-[-0.025em] text-[#211b17]">
              Patients &amp; records
            </h1>
            <p className="mt-[4px] text-[12px] text-[#716a65]">
              Bangkok Skin Hospital · records are not shared with other hospitals
            </p>
          </div>
          <button
            className="inline-flex h-[38px] shrink-0 items-center gap-[8px] rounded-[10px] border border-[#e4dfdb] bg-white px-[15px] text-[11px] font-semibold text-[#211b17] transition hover:bg-[#f7f4f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
            type="button"
          >
            <AddPatientIcon />
            Add patient
          </button>
        </header>

        <div className="mt-[14px] flex border-b border-[#e5dfdb]">
          <button
            aria-current={activeTab === "patients" ? "page" : undefined}
            className={`relative px-[13px] pb-[10px] text-[11px] font-semibold transition ${
              activeTab === "patients"
                ? "text-[#211b17] after:absolute after:inset-x-0 after:bottom-[-1px] after:h-[2px] after:bg-[#c75100]"
                : "text-[#756d67] hover:text-[#211b17]"
            }`}
            onClick={() => setActiveTab("patients")}
            type="button"
          >
            Patients
          </button>
          <button
            aria-current={activeTab === "recently-deleted" ? "page" : undefined}
            className={`relative px-[17px] pb-[10px] text-[11px] font-semibold transition ${
              activeTab === "recently-deleted"
                ? "text-[#211b17] after:absolute after:inset-x-0 after:bottom-[-1px] after:h-[2px] after:bg-[#c75100]"
                : "text-[#756d67] hover:text-[#211b17]"
            }`}
            onClick={() => setActiveTab("recently-deleted")}
            type="button"
          >
            Recently deleted · {deletedCount}
          </button>
        </div>

        <section
          aria-label="Filter patients"
          className="mt-[13px] flex flex-wrap items-center gap-[10px]"
        >
          <label className="flex h-[37px] w-[280px] max-w-full items-center gap-[9px] rounded-[10px] border border-[#e4dfdb] bg-white px-[12px] focus-within:border-[#c95708] focus-within:ring-2 focus-within:ring-[#c95708]/15">
            <SearchIcon />
            <span className="sr-only">Search by name or HN</span>
            <input
              className="min-w-0 flex-1 bg-transparent text-[12px] text-[#211b17] outline-none placeholder:text-[#85807c]"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Name or HN"
              type="search"
              value={query}
            />
          </label>

          {activeTab === "patients" && (
            <label className="flex cursor-pointer items-center gap-[8px] text-[11px] text-[#756d67]">
              <input
                checked={showDeleted}
                className="peer sr-only"
                onChange={(event) => setShowDeleted(event.target.checked)}
                type="checkbox"
              />
              <span className="relative h-[20px] w-[34px] rounded-full border border-[#d9d3ce] bg-white transition peer-checked:border-[#c75100] peer-checked:bg-[#c75100] after:absolute after:left-[3px] after:top-[3px] after:size-[12px] after:rounded-full after:bg-[#bcb5af] after:transition peer-checked:after:translate-x-[14px] peer-checked:after:bg-white" />
              Show deleted patients
            </label>
          )}
        </section>

        <div className="mt-[13px] overflow-x-auto rounded-[13px] border border-[#e5dfdb] bg-white">
          <table className="w-full min-w-[790px] border-collapse text-left">
            <thead>
              <tr className="h-[35px] border-b border-[#e5dfdb] text-[9px] font-semibold uppercase tracking-[0.08em] text-[#756d67]">
                <th className="w-[13%] px-[13px]">HN</th>
                <th className="w-[18%] px-[13px]">Patient</th>
                <th className="w-[7%] px-[13px]">Age</th>
                <th className="w-[13%] px-[13px]">Last visit</th>
                <th className="w-[8%] px-[13px]">Logs</th>
                <th className="w-[10%] px-[13px]">Photos</th>
                <th className="w-[12%] px-[13px]">Status</th>
                <th className="w-[19%] px-[13px] text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {patients.map((patient) => (
                <tr
                  className="h-[51px] border-b border-[#e5dfdb] last:border-b-0"
                  key={patient.hn}
                >
                  <td className="px-[13px] text-[11px] font-semibold text-[#211b17]">
                    {patient.hn}
                  </td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">
                    {patient.name}
                  </td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">
                    {patient.age}
                  </td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">
                    {patient.lastVisit}
                  </td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">
                    {patient.logs}
                  </td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">
                    {patient.photos}
                  </td>
                  <td className="px-[13px]">
                    <span
                      className={`rounded-full px-[9px] py-[3px] text-[9px] font-semibold ${
                        patient.status === "Active"
                          ? "bg-[#e3f4e4] text-[#357342]"
                          : "bg-[#f1ece8] text-[#756d67]"
                      }`}
                    >
                      {patient.status}
                    </span>
                  </td>
                  <td className="px-[13px]">
                    <div className="flex justify-end gap-[5px]">
                      <button
                        className="h-[31px] rounded-[8px] border border-[#e4dfdb] bg-white px-[11px] text-[10px] font-semibold text-[#211b17] transition hover:bg-[#f7f4f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
                        type="button"
                      >
                        View
                      </button>
                      <button
                        className="h-[31px] rounded-[8px] border border-[#f1c9c2] bg-white px-[11px] text-[10px] font-semibold text-[#c84d3d] transition hover:bg-[#fff5f3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c84d3d]"
                        type="button"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {patients.length === 0 && (
                <tr>
                  <td
                    className="h-[100px] px-4 text-center text-[12px] text-[#827a74]"
                    colSpan={8}
                  >
                    No patients match your search.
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
