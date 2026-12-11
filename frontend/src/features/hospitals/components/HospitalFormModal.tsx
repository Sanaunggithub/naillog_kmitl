"use client";

import { useEffect, useState } from "react";
import type { CreateSystemHospitalInput } from "@/features/hospitals/api/hospitals";

type HospitalFormModalProps = {
  mode: "create" | "edit";
  initialValues?: CreateSystemHospitalInput;
  onClose: () => void;
  onSubmit: (input: CreateSystemHospitalInput) => void;
  submitting: boolean;
  error: string | null;
};

export default function HospitalFormModal({
  mode,
  initialValues,
  onClose,
  onSubmit,
  submitting,
  error,
}: HospitalFormModalProps) {
  const [nameEn, setNameEn] = useState(initialValues?.nameEn ?? "");
  const [address, setAddress] = useState(initialValues?.address ?? "");
  const [phone, setPhone] = useState(initialValues?.phone ?? "");

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) onClose();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, submitting]);

  return (
    <div
      aria-labelledby="hospital-form-title"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#211b17]/45 px-4 py-6"
      role="dialog"
    >
      <button
        aria-label="Close hospital form"
        className="absolute inset-0 cursor-default"
        disabled={submitting}
        onClick={onClose}
        type="button"
      />

      <div className="relative z-10 max-h-[calc(100vh-48px)] w-[472px] overflow-y-auto rounded-[17px] bg-white px-[24px] pb-[24px] pt-[22px] shadow-[0_20px_45px_rgba(33,27,23,0.22)]">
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
            id="hospital-form-title"
          >
            {mode === "create" ? "New hospital" : "Edit hospital"}
          </h2>
          <p className="mt-[4px] text-[11px] leading-[1.45] text-[#827a74]">
            Enter the hospital details to add it to Naillog.
          </p>
        </header>

        <form
          className="mt-[18px]"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit({
              nameEn: nameEn.trim(),
              address: address.trim(),
              phone: phone.trim(),
            });
          }}
        >
          <label
            className="mb-[7px] block text-[11px] font-semibold text-[#625b56]"
            htmlFor="hospital-form-name"
          >
            Hospital name
          </label>
          <input
            autoComplete="organization"
            className="h-[41px] w-full rounded-[9px] border border-[#e4dfdb] bg-white px-[12px] text-[12px] text-[#211b17] outline-none transition placeholder:text-[#aaa39d] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15"
            id="hospital-form-name"
            maxLength={120}
            onChange={(event) => setNameEn(event.target.value)}
            required
            value={nameEn}
          />

          <label
            className="mb-[7px] mt-[14px] block text-[11px] font-semibold text-[#625b56]"
            htmlFor="hospital-form-address"
          >
            Address
          </label>
          <textarea
            className="min-h-[82px] w-full resize-y rounded-[9px] border border-[#e4dfdb] bg-white px-[12px] py-[9px] text-[12px] text-[#211b17] outline-none transition placeholder:text-[#aaa39d] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15"
            id="hospital-form-address"
            maxLength={300}
            onChange={(event) => setAddress(event.target.value)}
            required
            value={address}
          />

          <label
            className="mb-[7px] mt-[14px] block text-[11px] font-semibold text-[#625b56]"
            htmlFor="hospital-form-phone"
          >
            Phone number
          </label>
          <input
            autoComplete="tel"
            className="h-[41px] w-full rounded-[9px] border border-[#e4dfdb] bg-white px-[12px] text-[12px] text-[#211b17] outline-none transition placeholder:text-[#aaa39d] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15"
            id="hospital-form-phone"
            maxLength={16}
            onChange={(event) => setPhone(event.target.value)}
            pattern="^\+[1-9][0-9]{7,14}$"
            placeholder="+6621234567"
            required
            title="Use international format, for example +6621234567."
            type="tel"
            value={phone}
          />
          <p className="mt-[5px] text-[10px] text-[#827a74]">
            Use international format, such as +6621234567.
          </p>

          {error && <p className="mt-4 text-sm text-red-700" role="alert">{error}</p>}
          <div className="mt-[24px] flex justify-end gap-[8px]">
            <button
              className="h-[39px] rounded-[10px] border border-[#e4dfdb] bg-white px-[16px] text-[11px] font-semibold text-[#211b17] transition hover:bg-[#f7f4f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
              disabled={submitting}
              onClick={onClose}
              type="button"
            >
              Cancel
            </button>
            <button
              className="h-[39px] rounded-[10px] bg-[#c75100] px-[16px] text-[11px] font-semibold text-white transition hover:bg-[#ae4700] disabled:cursor-not-allowed disabled:opacity-60"
              disabled={submitting}
              type="submit"
            >
              {submitting
                ? mode === "create" ? "Creating..." : "Saving..."
                : mode === "create" ? "Create hospital" : "Save changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
