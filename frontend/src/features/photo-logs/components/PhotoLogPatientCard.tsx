import { CLINICAL_PATIENTS } from "@/features/patients/data/clinical-patients";

const PHOTO_LOG_PATIENT = CLINICAL_PATIENTS.find(
  (patient) => patient.id === "somchai-ruangrit",
);

export function PhotoLogPatientCard() {
  if (!PHOTO_LOG_PATIENT) {
    throw new Error("The photo-log preview patient is missing.");
  }

  return (
    <section
      aria-label="Patient"
      className="flex min-h-[68px] items-center gap-[12px] rounded-[17px] border border-[#e5dfdb] bg-white px-[13px] py-[11px] sm:min-h-[72px] sm:gap-[14px] sm:px-[16px]"
    >
      <span className="flex size-[42px] shrink-0 items-center justify-center rounded-full bg-[#fde9e1] text-[14px] font-semibold text-[#d94b00]">
        {PHOTO_LOG_PATIENT.initials}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-semibold leading-[1.35] text-[#211b17] sm:text-[16px]">
          {PHOTO_LOG_PATIENT.name}
        </span>
        <span className="mt-[2px] block text-[13px] leading-[1.35] text-[#827a74] sm:text-[14px]">
          {PHOTO_LOG_PATIENT.hospitalNumber}
        </span>
      </span>
    </section>
  );
}
