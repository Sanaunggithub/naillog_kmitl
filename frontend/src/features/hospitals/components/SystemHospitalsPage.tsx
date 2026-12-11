"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AdminSidebar,
  type AdminNavItem,
} from "@/components/layouts/admin-sidebar";
import {
  createSystemHospital,
  deleteSystemHospital,
  listSystemHospitals,
  type CreateSystemHospitalInput,
  type SystemHospital,
  updateSystemHospital,
} from "@/features/hospitals/api/hospitals";
import { ApiClientError } from "@/lib/api-client";
import HospitalFormModal from "@/features/hospitals/components/HospitalFormModal";
import DeleteHospitalModal from "@/features/hospitals/components/DeleteHospitalModal";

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
  const [hospitalsData, setHospitalsData] = useState<SystemHospital[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [editingHospital, setEditingHospital] = useState<SystemHospital | null>(null);
  const [pendingDeleteHospital, setPendingDeleteHospital] =
    useState<SystemHospital | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadHospitals = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listSystemHospitals();
      setHospitalsData(result.items);
    } catch (loadError) {
      if (loadError instanceof ApiClientError) {
        setError(loadError.message);
      } else {
        setError("Couldn't load hospitals. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHospitals();
  }, [loadHospitals]);

  const hospitals = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return hospitalsData.filter((hospital) => {
      const matchesQuery =
        normalizedQuery.length === 0 ||
        `${hospital.nameEn} ${hospital.address} ${hospital.phoneNumber}`
          .toLowerCase()
          .includes(normalizedQuery);
      const matchesStatus =
        showDeleted || hospital.status === "active";

      return matchesQuery && matchesStatus;
    });
  }, [hospitalsData, query, showDeleted]);

  const activeHospitalCount = hospitalsData.filter(
    (hospital) => hospital.status === "active",
  ).length;

  const closeCreateModal = useCallback(() => {
    if (creating) return;
    setCreateModalOpen(false);
    setCreateError(null);
  }, [creating]);

  async function handleCreateHospital(input: CreateSystemHospitalInput) {
    setCreating(true);
    setCreateError(null);
    setSuccess(null);
    try {
      await createSystemHospital(input);
      setCreateModalOpen(false);
      setSuccess("Hospital created successfully.");
      await loadHospitals();
    } catch (createFailure) {
      if (createFailure instanceof ApiClientError) {
        setCreateError(
          createFailure.code === "HOSPITAL_NAME_IN_USE"
            ? "A hospital with this name already exists."
            : createFailure.message,
        );
      } else {
        setCreateError("Couldn't create the hospital. Please try again.");
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleUpdateHospital(
    hospital: SystemHospital,
    input: CreateSystemHospitalInput,
  ) {
    setActionBusy(hospital.id);
    setActionError(null);
    setSuccess(null);
    try {
      await updateSystemHospital(hospital.id, input);
      setEditingHospital(null);
      setSuccess("Hospital updated successfully.");
      await loadHospitals();
    } catch (updateFailure) {
      setActionError(
        updateFailure instanceof ApiClientError
          ? updateFailure.code === "HOSPITAL_NAME_IN_USE"
            ? "A hospital with this name already exists."
            : updateFailure.message
          : "Couldn't update the hospital. Please try again.",
      );
    } finally {
      setActionBusy(null);
    }
  }

  async function handleDeleteHospital(hospital: SystemHospital) {
    setActionBusy(hospital.id);
    setActionError(null);
    setSuccess(null);
    try {
      await deleteSystemHospital(hospital.id);
      setPendingDeleteHospital(null);
      setSuccess("Hospital deleted successfully.");
      await loadHospitals();
    } catch (deleteFailure) {
      setActionError(
        deleteFailure instanceof ApiClientError
          ? deleteFailure.message
          : "Couldn't delete the hospital. Please try again.",
      );
    } finally {
      setActionBusy(null);
    }
  }

  return (
    <div className="flex min-h-screen bg-[#faf8f5] max-md:flex-col">
      <AdminSidebar
        activeHref="/system-admin/hospitals"
        navItems={NAV_ITEMS}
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
              {loading ? "Loading hospitals..." : `${activeHospitalCount} active hospitals`}
            </p>
          </div>
          <button
            className="inline-flex h-[38px] shrink-0 items-center gap-[8px] rounded-[11px] bg-[#c75100] px-[16px] text-[11px] font-semibold text-white transition hover:bg-[#ae4700] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c75100] active:bg-[#963d00]"
            onClick={() => {
              setCreateError(null);
              setSuccess(null);
              setCreateModalOpen(true);
            }}
            type="button"
          >
            <HospitalIcon />
            <span>New hospital</span>
          </button>
        </header>

        {success && (
          <p className="mt-[12px] text-[12px] font-medium text-[#357342]" role="status">
            {success}
          </p>
        )}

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
              aria-label="Show deleted hospitals"
              checked={showDeleted}
              className="peer sr-only"
              onChange={(event) => setShowDeleted(event.target.checked)}
              type="checkbox"
            />
            <span className="relative h-[20px] w-[34px] rounded-full border border-[#d9d3ce] bg-white transition peer-checked:border-[#c75100] peer-checked:bg-[#c75100] after:absolute after:left-[3px] after:top-[3px] after:size-[12px] after:rounded-full after:bg-[#bcb5af] after:transition peer-checked:after:translate-x-[14px] peer-checked:after:bg-white" />
            Show deleted hospitals
          </label>
        </div>

        {actionError && !editingHospital && !pendingDeleteHospital && (
          <p className="mt-[12px] text-[12px] text-red-700" role="alert">
            {actionError}
          </p>
        )}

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
              {loading && (
                <tr>
                  <td className="h-[100px] px-4 text-center text-[12px] text-[#827a74]" colSpan={8}>
                    Loading hospitals...
                  </td>
                </tr>
              )}
              {error && (
                <tr>
                  <td className="h-[100px] px-4 text-center text-[12px] text-[#827a74]" colSpan={8}>
                    <p>{error}</p>
                    <button
                      className="mt-[8px] rounded-[8px] border border-[#e4dfdb] px-[10px] py-[5px] font-semibold text-[#211b17]"
                      onClick={() => void loadHospitals()}
                      type="button"
                    >
                      Retry
                    </button>
                  </td>
                </tr>
              )}
              {!loading && !error && hospitals.map((hospital) => (
                <tr
                  className="h-[58px] border-b border-[#e5dfdb] last:border-b-0"
                  key={hospital.id}
                >
                  <td className="px-[13px]">
                    <p className="text-[11px] font-semibold text-[#211b17]">
                      {hospital.nameEn}
                    </p>
                    <p className="mt-[2px] text-[9px] text-[#827a74]">
                      {hospital.address}
                    </p>
                  </td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">
                    {hospital.phoneNumber}
                  </td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">{hospital.counts.hospitalAdmins}</td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">{hospital.counts.doctors}</td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">{hospital.counts.staff}</td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">{hospital.counts.patients}</td>
                  <td className="px-[13px]">
                    <span
                      className={`rounded-full px-[9px] py-[3px] text-[9px] font-semibold ${
                        hospital.status === "active"
                          ? "bg-[#e3f4e4] text-[#357342]"
                          : "bg-[#f1c9c2] text-[#c84d3d]"
                      }`}
                    >
                      {hospital.status === "active" ? "Active" : "Deleted"}
                    </span>
                  </td>
                  <td className="px-[13px]">
                    <div className="flex justify-end gap-[5px]">
                      {hospital.status === "active" ? (
                        <>
                          <button
                            aria-label={`Edit ${hospital.nameEn}`}
                            className="h-[31px] rounded-[8px] border border-[#e4dfdb] bg-white px-[10px] text-[10px] font-semibold text-[#211b17] transition hover:bg-[#f6f3f0] disabled:cursor-not-allowed disabled:opacity-50"
                            disabled={actionBusy !== null}
                            onClick={() => {
                              setActionError(null);
                              setSuccess(null);
                              setEditingHospital(hospital);
                            }}
                            type="button"
                          >
                            Edit
                          </button>
                          <button
                            aria-label={`Delete ${hospital.nameEn}`}
                            className="h-[31px] rounded-[8px] border border-[#f1c9c2] bg-white px-[10px] text-[10px] font-semibold text-[#c84d3d] transition hover:bg-[#fff5f3] disabled:cursor-not-allowed disabled:opacity-50"
                            disabled={actionBusy !== null}
                            onClick={() => {
                              setActionError(null);
                              setSuccess(null);
                              setPendingDeleteHospital(hospital);
                            }}
                            type="button"
                          >
                            {actionBusy === hospital.id ? "Working..." : "Delete"}
                          </button>
                        </>
                      ) : (
                        <span className="text-[10px] text-[#827a74]">—</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && !error && hospitals.length === 0 && (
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
      {createModalOpen && (
        <HospitalFormModal
          error={createError}
          mode="create"
          onClose={closeCreateModal}
          onSubmit={(input) => void handleCreateHospital(input)}
          submitting={creating}
        />
      )}
      {editingHospital && (
        <HospitalFormModal
          error={actionError}
          initialValues={{
            nameEn: editingHospital.nameEn,
            address: editingHospital.address,
            phone: editingHospital.phoneNumber,
          }}
          mode="edit"
          onClose={() => {
            if (actionBusy) return;
            setEditingHospital(null);
            setActionError(null);
          }}
          onSubmit={(input) => void handleUpdateHospital(editingHospital, input)}
          submitting={actionBusy === editingHospital.id}
        />
      )}
      {pendingDeleteHospital && (
        <DeleteHospitalModal
          error={actionError}
          hospitalName={pendingDeleteHospital.nameEn}
          onCancel={() => {
            if (actionBusy) return;
            setPendingDeleteHospital(null);
            setActionError(null);
          }}
          onConfirm={() => void handleDeleteHospital(pendingDeleteHospital)}
          submitting={actionBusy === pendingDeleteHospital.id}
        />
      )}
    </div>
  );
}
