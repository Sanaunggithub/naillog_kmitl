import type { ReactNode } from "react";
import type { ClinicalPatient } from "@/features/patients/data/clinical-patients";

export function PatientPhotoLogHeader({
  patient,
  aside,
}: {
  patient: ClinicalPatient;
  aside?: ReactNode;
}) {
  return (
    <section
      aria-label="Patient"
      className="flex min-h-[76px] items-center gap-[12px] rounded-[18px] border border-[#e5dfdb] bg-white px-[14px] py-[12px] sm:min-h-[84px] sm:gap-[15px] sm:px-[17px]"
    >
      <span className="flex size-[44px] shrink-0 items-center justify-center rounded-full bg-[#fde9e1] text-[13px] font-semibold text-[#d94b00] sm:size-[48px] sm:text-[14px]">
        {patient.initials}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold leading-[1.35] text-[#211b17] sm:text-[16px]">
          {patient.name}
        </span>
        <span className="mt-[2px] block text-[13px] leading-[1.35] text-[#827a74] sm:text-[14px]">
          {patient.hospitalNumber}
        </span>
      </span>
      {aside}
    </section>
  );
}
