"use client";

import { useEffect, useState } from "react";
import type { SystemHospital } from "@/features/hospitals/api/hospitals";
import type {
  SystemInvitationInput,
  SystemInvitationRole,
} from "@/features/invitations/api/system-invitations";

type InviteSystemAdminModalProps = {
  hospitals: SystemHospital[];
  hospitalsLoading: boolean;
  hospitalsError: string | null;
  onRetryHospitals: () => void;
  onClose: () => void;
  onSubmit: (input: SystemInvitationInput) => void;
  submitting: boolean;
  error: string | null;
};

const ROLE_OPTIONS: { name: string; value: SystemInvitationRole; description: string }[] = [
  {
    name: "Hospital admin",
    value: "hospital_admin",
    description: "Manages users, patients and settings for one hospital.",
  },
  {
    name: "System admin",
    value: "system_admin",
    description: "Manages hospitals, admin roles, backups and the platform audit log.",
  },
];

const FIELD_CLASS =
  "h-[41px] w-full rounded-[9px] border border-[#e4dfdb] bg-white px-[12px] text-[12px] text-[#211b17] outline-none transition placeholder:text-[#aaa39d] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15 disabled:bg-[#f7f4f1]";

export default function InviteSystemAdminModal({
  hospitals,
  hospitalsLoading,
  hospitalsError,
  onRetryHospitals,
  onClose,
  onSubmit,
  submitting,
  error,
}: InviteSystemAdminModalProps) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<SystemInvitationRole>("hospital_admin");
  const [hospitalId, setHospitalId] = useState("");
  const selectedHospitalId = hospitals.some((hospital) => hospital.id === hospitalId)
    ? hospitalId
    : (hospitals[0]?.id ?? "");
  const needsHospital = role === "hospital_admin";
  const canSubmit = !submitting && (!needsHospital || selectedHospitalId !== "");

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) onClose();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, submitting]);

  return (
    <div
      aria-labelledby="invite-system-admin-title"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#211b17]/45 px-4 py-6"
      role="dialog"
    >
      <button
        aria-label="Close invite admin dialog"
        className="absolute inset-0 cursor-default"
        onClick={submitting ? undefined : onClose}
        type="button"
      />

      <div className="relative z-10 max-h-[calc(100vh-48px)] w-[472px] max-w-full overflow-y-auto rounded-[17px] bg-white px-[24px] pb-[24px] pt-[22px] shadow-[0_20px_45px_rgba(33,27,23,0.22)]">
        <button
          aria-label="Close"
          className="absolute right-[14px] top-[14px] flex size-[27px] items-center justify-center rounded-full border border-[#e5dfdb] text-[17px] leading-none text-[#756d67] transition hover:bg-[#f7f4f1] hover:text-[#211b17] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
          disabled={submitting}
          onClick={onClose}
          type="button"
        >
          <span aria-hidden="true" className="-mt-[2px]">×</span>
        </button>

        <header className="pr-10">
          <h2
            className="text-[17px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#211b17]"
            id="invite-system-admin-title"
          >
            Invite admin
          </h2>
          <p className="mt-[4px] text-[11px] leading-[1.45] text-[#827a74]">
            They&apos;ll get an email with a sign-up link that expires in 7 days.
          </p>
        </header>

        <form
          className="mt-[16px]"
          onSubmit={(event) => {
            event.preventDefault();
            if (!canSubmit) return;
            const trimmed = email.trim();
            onSubmit(
              needsHospital
                ? { email: trimmed, roles: ["hospital_admin"], hospitalId: selectedHospitalId }
                : { email: trimmed, roles: ["system_admin"] },
            );
          }}
        >
          <label
            className="mb-[7px] block text-[11px] font-semibold text-[#625b56]"
            htmlFor="invite-admin-email"
          >
            Email address
          </label>
          <input
            autoComplete="email"
            className={FIELD_CLASS}
            id="invite-admin-email"
            maxLength={254}
            name="email"
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@example.com"
            required
            type="email"
            value={email}
          />

          <fieldset className="mt-[16px]">
            <legend className="mb-[7px] text-[11px] font-semibold text-[#625b56]">
              Role
            </legend>
            <div className="space-y-[7px]">
              {ROLE_OPTIONS.map((option) => {
                const selected = role === option.value;

                return (
                  <label
                    className={`flex min-h-[53px] cursor-pointer items-start gap-[10px] rounded-[10px] border px-[10px] py-[9px] transition ${
                      selected
                        ? "border-[#ef8660] bg-[#fffaf7]"
                        : "border-[#e4dfdb] bg-white hover:border-[#cfc7c1]"
                    }`}
                    key={option.value}
                  >
                    <input
                      checked={selected}
                      className="mt-[2px] size-[17px] shrink-0 accent-[#c75100]"
                      name="role"
                      onChange={() => setRole(option.value)}
                      type="radio"
                      value={option.value}
                    />
                    <span>
                      <span className="block text-[11px] font-semibold text-[#211b17]">
                        {option.name}
                      </span>
                      <span className="mt-[2px] block text-[9.5px] leading-[1.35] text-[#827a74]">
                        {option.description}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {needsHospital && (
            <div className="mt-[14px]">
              <label
                className="mb-[7px] block text-[11px] font-semibold text-[#625b56]"
                htmlFor="invite-admin-hospital"
              >
                Hospital
              </label>
              <select
                className={FIELD_CLASS}
                disabled={hospitalsLoading || Boolean(hospitalsError) || hospitals.length === 0}
                id="invite-admin-hospital"
                onChange={(event) => setHospitalId(event.target.value)}
                value={selectedHospitalId}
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
              {hospitalsError && (
                <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-red-700">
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
            </div>
          )}

          {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
          <div className="mt-[29px] flex justify-end gap-[8px]">
            <button
              className="h-[39px] rounded-[10px] border border-[#e4dfdb] bg-white px-[16px] text-[11px] font-semibold text-[#211b17] transition hover:bg-[#f7f4f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
              disabled={submitting}
              onClick={onClose}
              type="button"
            >
              Cancel
            </button>
            <button
              className="h-[39px] rounded-[10px] bg-[#c75100] px-[16px] text-[11px] font-semibold text-white transition hover:bg-[#ae4700] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c75100] disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!canSubmit}
              type="submit"
            >
              {submitting ? "Sending..." : "Send invitation"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
