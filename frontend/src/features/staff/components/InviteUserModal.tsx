"use client";

import { useEffect, useState } from "react";
import type { InvitationInput, InvitationRole } from "@/features/invitations/api/invitations";

type InviteUserModalProps = {
  open: boolean;
  hospitalName: string;
  onClose: () => void;
  onSubmit: (input: InvitationInput) => void;
  submitting: boolean;
  error: string | null;
};

const ROLE_OPTIONS = [
  {
    name: "Hospital admin",
    value: "hospital_admin",
    description: "Manages users, patients and records on the admin website.",
  },
  {
    name: "Doctor",
    value: "doctor",
    description: "Captures and reviews photos and writes notes in the Naillog app.",
  },
  {
    name: "Hospital staff",
    value: "hospital_staff",
    description: "Same patient and record rights as a doctor.",
  },
] as const;

export default function InviteUserModal({
  open,
  hospitalName,
  onClose,
  onSubmit,
  submitting,
  error,
}: InviteUserModalProps) {
  const [email, setEmail] = useState("");
  const [selectedRoles, setSelectedRoles] = useState<InvitationRole[]>(["doctor"]);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) onClose();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose, submitting]);

  if (!open) return null;

  const toggleRole = (role: InvitationRole) => {
    setSelectedRoles((current) =>
      current.includes(role)
        ? current.filter((item) => item !== role)
        : [...current, role],
    );
  };

  return (
    <div
      aria-labelledby="invite-user-title"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#211b17]/45 px-4 py-6"
      role="dialog"
    >
      <button
        aria-label="Close invite user dialog"
        className="absolute inset-0 cursor-default"
        onClick={submitting ? undefined : onClose}
        type="button"
      />

      <div className="relative z-10 max-h-[calc(100vh-48px)] w-[472px] overflow-y-auto rounded-[17px] bg-white px-[24px] pb-[24px] pt-[22px] shadow-[0_20px_45px_rgba(33,27,23,0.22)]">
        <button
          aria-label="Close"
          className="absolute right-[14px] top-[14px] flex size-[27px] items-center justify-center rounded-full border border-[#e5dfdb] text-[17px] leading-none text-[#756d67] transition hover:bg-[#f7f4f1] hover:text-[#211b17] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
          onClick={onClose}
          disabled={submitting}
          type="button"
        >
          <span aria-hidden="true" className="-mt-[2px]">×</span>
        </button>

        <header className="pr-10">
          <h2
            className="text-[17px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#211b17]"
            id="invite-user-title"
          >
            Invite to {hospitalName}
          </h2>
          <p className="mt-[4px] text-[11px] leading-[1.45] text-[#827a74]">
            They&apos;ll get an email with a sign-up link that expires in 7 days.
          </p>
        </header>

        <form
          className="mt-[16px]"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit({
              email: email.trim(),
              roles: selectedRoles,
              ...(message.trim() ? { message: message.trim() } : {}),
            });
          }}
        >
          <label
            className="mb-[7px] block text-[11px] font-semibold text-[#625b56]"
            htmlFor="invite-email"
          >
            Email address
          </label>
          <input
            autoComplete="email"
            className="h-[41px] w-full rounded-[9px] border border-[#e4dfdb] bg-white px-[12px] text-[12px] text-[#211b17] outline-none transition placeholder:text-[#aaa39d] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15"
            id="invite-email"
            name="email"
            maxLength={254}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@example.com"
            required
            type="email"
            value={email}
          />

          <fieldset className="mt-[16px]">
            <legend className="mb-[7px] text-[11px] font-semibold text-[#625b56]">
              Roles
            </legend>
            <div className="space-y-[7px]">
              {ROLE_OPTIONS.map((role) => {
                const selected = selectedRoles.includes(role.value);

                return (
                  <label
                    className={`flex min-h-[53px] cursor-pointer items-start gap-[10px] rounded-[10px] border px-[10px] py-[9px] transition ${
                      selected
                        ? "border-[#ef8660] bg-[#fffaf7]"
                        : "border-[#e4dfdb] bg-white hover:border-[#cfc7c1]"
                    }`}
                    key={role.name}
                  >
                    <input
                      checked={selected}
                      className="mt-[2px] size-[17px] shrink-0 accent-[#c75100]"
                      onChange={() => toggleRole(role.value)}
                      type="checkbox"
                    />
                    <span>
                      <span className="block text-[11px] font-semibold text-[#211b17]">
                        {role.name}
                      </span>
                      <span className="mt-[2px] block text-[9.5px] leading-[1.35] text-[#827a74]">
                        {role.description}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <label
            className="mb-[7px] mt-[14px] block text-[11px] font-medium text-[#625b56]"
            htmlFor="invite-message"
          >
            Message (optional)
          </label>
          <textarea
            className="h-[74px] w-full resize-none rounded-[9px] border border-[#e4dfdb] bg-white px-[12px] py-[9px] text-[12px] text-[#211b17] outline-none transition placeholder:text-[#aaa39d] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15"
            id="invite-message"
            name="message"
            maxLength={2000}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Add a short note to the invitation"
            value={message}
          />

          {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
          <div className="mt-[29px] flex justify-end gap-[8px]">
            <button
              className="h-[39px] rounded-[10px] border border-[#e4dfdb] bg-white px-[16px] text-[11px] font-semibold text-[#211b17] transition hover:bg-[#f7f4f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
              onClick={onClose}
              disabled={submitting}
              type="button"
            >
              Cancel
            </button>
            <button
              className="h-[39px] rounded-[10px] border border-[#e4dfdb] bg-white px-[16px] text-[11px] font-semibold text-[#625b56] transition hover:border-[#c75100] hover:text-[#c75100] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c75100]"
              disabled={selectedRoles.length === 0 || submitting}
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
