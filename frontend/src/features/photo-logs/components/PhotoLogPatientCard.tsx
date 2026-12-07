import type { ClinicalPatient } from "@/features/patients/data/clinical-patients";

export function PhotoLogPatientCard({ patient }: { patient: ClinicalPatient }) {
  return (
    <section
      aria-label="Patient"
      className="flex min-h-[68px] items-center gap-[12px] rounded-[17px] border border-[#e5dfdb] bg-white px-[13px] py-[11px] sm:min-h-[72px] sm:gap-[14px] sm:px-[16px]"
    >
      <span className="flex size-[42px] shrink-0 items-center justify-center rounded-full bg-[#fde9e1] text-[14px] font-semibold text-[#d94b00]">
        {patient.initials}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-semibold leading-[1.35] text-[#211b17] sm:text-[16px]">
          {patient.name}
        </span>
        <span className="mt-[2px] block text-[13px] leading-[1.35] text-[#827a74] sm:text-[14px]">
          {patient.hospitalNumber}
        </span>
      </span>
    </section>
  );
}
