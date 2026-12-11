"use client";

import { useEffect } from "react";

type DeleteHospitalModalProps = {
  hospitalName: string;
  onCancel: () => void;
  onConfirm: () => void;
  submitting: boolean;
  error: string | null;
};

export default function DeleteHospitalModal({
  hospitalName,
  onCancel,
  onConfirm,
  submitting,
  error,
}: DeleteHospitalModalProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) onCancel();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onCancel, submitting]);

  return (
    <div
      aria-describedby="delete-hospital-description"
      aria-labelledby="delete-hospital-title"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#211b17]/45 px-4 py-6"
      role="dialog"
    >
      <button
        aria-label="Close delete hospital confirmation"
        className="absolute inset-0 cursor-default"
        disabled={submitting}
        onClick={onCancel}
        type="button"
      />

      <section className="relative z-10 w-full max-w-[430px] rounded-[17px] bg-white px-[24px] pb-[22px] pt-[24px] shadow-[0_20px_45px_rgba(33,27,23,0.22)]">
        <div className="flex items-start gap-[13px]">
          <span
            aria-hidden="true"
            className="flex size-[38px] shrink-0 items-center justify-center rounded-full bg-[#fff0ed] text-[19px] font-semibold text-[#c84d3d]"
          >
            !
          </span>
          <div className="pt-[2px]">
            <h2
              className="text-[17px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#211b17]"
              id="delete-hospital-title"
            >
              Delete Hospital?
            </h2>
            <p
              className="mt-[7px] text-[12px] leading-[1.55] text-[#625b56]"
              id="delete-hospital-description"
            >
              <span className="font-semibold text-[#211b17]">{hospitalName}</span>{" "}
              will be marked as deleted and removed from the active hospitals list.
              This does not permanently erase its records.
            </p>
          </div>
        </div>

        {error && (
          <p className="mt-[16px] text-[12px] text-red-700" role="alert">
            {error}
          </p>
        )}

        <div className="mt-[24px] flex justify-end gap-[8px]">
          <button
            className="h-[39px] rounded-[10px] border border-[#e4dfdb] bg-white px-[16px] text-[11px] font-semibold text-[#211b17] transition hover:bg-[#f7f4f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
            disabled={submitting}
            onClick={onCancel}
            type="button"
          >
            Cancel
          </button>
          <button
            className="h-[39px] rounded-[10px] bg-[#c84d3d] px-[16px] text-[11px] font-semibold text-white transition hover:bg-[#b34435] disabled:cursor-not-allowed disabled:opacity-60"
            disabled={submitting}
            onClick={onConfirm}
            type="button"
          >
            {submitting ? "Deleting..." : "Delete Hospital"}
          </button>
        </div>
      </section>
    </div>
  );
}
