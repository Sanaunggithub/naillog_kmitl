"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import ClinicalBottomNavigation from "@/features/clinical-home/components/ClinicalBottomNavigation";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import {
  CLINICAL_PATIENTS,
  CLINICAL_PATIENT_TAG_FILTERS,
  type ClinicalPatient,
  type ClinicalPatientTagId,
} from "@/features/patients/data/clinical-patients";

const TAG_STYLES: Record<
  ClinicalPatientTagId,
  { label: string; dot: string; badge: string }
> = {
  "follow-up-dec": {
    label: "Follow-up Dec",
    dot: "bg-[#e77528]",
    badge: "bg-[#fde7d5] text-[#98410d]",
  },
  "teaching-case": {
    label: "Teaching case",
    dot: "bg-[#4b86d5]",
    badge: "bg-[#e5efff] text-[#315d98]",
  },
  "on-terbinafine": {
    label: "On terbinafine",
    dot: "bg-[#399653]",
    badge: "bg-[#dff4e3] text-[#28673b]",
  },
  "research-cohort": {
    label: "Research cohort",
    dot: "bg-[#9064c2]",
    badge: "bg-[#efe5ff] text-[#60438d]",
  },
  "check-culture": {
    label: "Check culture",
    dot: "bg-[#d64b4b]",
    badge: "bg-[#fde1e1] text-[#a62d2d]",
  },
};

function PatientCard({ patient }: { patient: ClinicalPatient }) {
  const visibleTags = patient.tags.slice(0, 2);
  const hiddenTagCount = patient.tags.length - visibleTags.length;

  return (
    <Link
      aria-label={`View ${patient.name}'s photo logs`}
      className="block rounded-[17px] outline-none focus-visible:ring-2 focus-visible:ring-[#c95708] focus-visible:ring-offset-2"
      href={`/doctor/patients/${patient.id}/logs`}
    >
      <article className="flex min-h-[96px] items-center gap-[14px] rounded-[17px] border border-[#e5dfdb] bg-white px-[13px] py-[13px] transition hover:border-[#d1c8c2] sm:min-h-[100px] sm:gap-[16px] sm:px-[16px]">
      <span className="flex size-[46px] shrink-0 items-center justify-center rounded-full bg-[#fde9e1] text-[14px] font-semibold text-[#d94b00]">
        {patient.initials}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-[15px] font-semibold leading-[1.35] text-[#211b17] sm:text-[16px]">
          {patient.name}
        </h2>
        <p className="mt-[2px] text-[13px] leading-[1.35] text-[#716a65] sm:text-[14px]">
          {patient.hospitalNumber} · Last visit {patient.lastVisit}
        </p>
        {patient.tags.length > 0 && (
          <ul aria-label={`${patient.name} tags`} className="mt-[7px] flex flex-wrap items-center gap-[5px]">
            {visibleTags.map((tagId) => (
              <li
                className={`inline-flex items-center gap-[5px] rounded-full px-[8px] py-[3px] text-[11px] font-semibold leading-[1.2] ${TAG_STYLES[tagId].badge}`}
                key={tagId}
              >
                <span
                  aria-hidden="true"
                  className={`size-[9px] rounded-full ${TAG_STYLES[tagId].dot}`}
                />
                {TAG_STYLES[tagId].label}
              </li>
            ))}
            {hiddenTagCount > 0 && (
              <li className="text-[11px] font-medium text-[#716a65]">
                +{hiddenTagCount}
              </li>
            )}
          </ul>
        )}
      </div>
      <ClinicalIcon
        className="size-[20px] shrink-0 text-[#9b928c]"
        name="chevron"
      />
      </article>
    </Link>
  );
}

export default function ClinicalPatientsPage() {
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<
    "all" | ClinicalPatientTagId
  >("all");

  const patients = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return CLINICAL_PATIENTS.filter((patient) => {
      const matchesQuery =
        normalizedQuery.length === 0 ||
        `${patient.name} ${patient.hospitalNumber}`
          .toLowerCase()
          .includes(normalizedQuery);
      const matchesFilter =
        activeFilter === "all" || patient.tags.includes(activeFilter);

      return matchesQuery && matchesFilter;
    });
  }, [activeFilter, query]);

  return (
    <main className="min-h-screen bg-[#faf8f5] pb-[106px] sm:pb-[112px]">
      <div className="mx-auto w-full max-w-[1080px] px-6 pb-8 pt-[24px] sm:px-8 sm:pt-[30px] lg:px-12 lg:pt-[38px]">
        <header className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-[26px] font-semibold leading-[1.2] tracking-[-0.03em] text-[#211b17] sm:text-[30px]">
              Patients
            </h1>
            <p className="mt-[5px] max-w-[420px] text-[13px] leading-[1.45] text-[#716a65] sm:text-[15px]">
              Bangkok Skin Hospital · search by name or HN
            </p>
          </div>
          <Link
            className="inline-flex h-[48px] shrink-0 items-center gap-[8px] rounded-full bg-[#d94b00] px-[17px] text-[14px] font-semibold text-white shadow-[0_8px_16px_rgba(181,66,0,0.15)] transition hover:bg-[#c94300] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c75100] sm:px-[20px] sm:text-[15px]"
            href="/doctor/patients/new"
          >
            <ClinicalIcon className="size-[18px]" name="plus" />
            Add
          </Link>
        </header>

        <div className="mt-[20px]">
          <label className="flex h-[53px] items-center gap-[13px] rounded-[16px] border border-[#e5dfdb] bg-white px-[16px] text-[#918982] transition focus-within:border-[#c95708] focus-within:ring-2 focus-within:ring-[#c95708]/15 sm:h-[56px]">
            <ClinicalIcon className="size-[19px] shrink-0" name="search" />
            <span className="sr-only">Search patients by name or HN number</span>
            <input
              className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-[#211b17] outline-none placeholder:text-[#9a928c] sm:text-[15px]"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name or HN number"
              type="search"
              value={query}
            />
          </label>
        </div>

        <div
          aria-label="Filter patients"
          className="mt-[12px] flex items-center gap-[7px] overflow-x-auto pb-[2px] sm:gap-[8px] lg:flex-wrap lg:overflow-visible"
          role="group"
        >
          <button
            aria-label="Clear search and tag filters"
            className="flex size-[40px] shrink-0 items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[#625b56] transition hover:border-[#d1c8c2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
            onClick={() => {
              setQuery("");
              setActiveFilter("all");
            }}
            title="Clear search and tag filters"
            type="button"
          >
            <ClinicalIcon className="size-[17px]" name="filter" />
          </button>
          {CLINICAL_PATIENT_TAG_FILTERS.map((filter) => {
            const isActive = activeFilter === filter.id;
            const tagStyle =
              filter.id === "all" ? undefined : TAG_STYLES[filter.id];

            return (
              <button
                aria-pressed={isActive}
                className={`inline-flex h-[40px] shrink-0 items-center gap-[7px] rounded-full border px-[14px] text-[13px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:px-[15px] sm:text-[14px] ${
                  isActive
                    ? "border-[#211b17] bg-[#211b17] text-white"
                    : "border-[#e5dfdb] bg-white text-[#625b56] hover:border-[#d1c8c2]"
                }`}
                key={filter.id}
                onClick={() => setActiveFilter(filter.id)}
                type="button"
              >
                {tagStyle && (
                  <span
                    aria-hidden="true"
                    className={`size-[10px] rounded-full ${tagStyle.dot}`}
                  />
                )}
                {filter.label}
              </button>
            );
          })}
        </div>

        <section
          aria-label="Patient records"
          className="mt-[17px] space-y-[9px] sm:mt-[19px] sm:space-y-[10px]"
        >
          {patients.length > 0 ? (
            patients.map((patient) => (
              <PatientCard key={patient.id} patient={patient} />
            ))
          ) : (
            <p className="rounded-[17px] border border-[#e5dfdb] bg-white px-5 py-7 text-center text-[14px] text-[#716a65]">
              No patients match your search and filters.
            </p>
          )}
        </section>
      </div>

      <ClinicalBottomNavigation active="patients" />
    </main>
  );
}
