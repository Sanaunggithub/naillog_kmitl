import type { PatientTagColor } from "@/features/patients/api/patients";

export const PATIENT_TAG_PRESENTATION: Record<
  PatientTagColor,
  { dot: string; badge: string }
> = {
  orange: {
    dot: "bg-[#e77528]",
    badge: "bg-[#fde7d5] text-[#98410d]",
  },
  red: {
    dot: "bg-[#d64b4b]",
    badge: "bg-[#fde1e1] text-[#a62d2d]",
  },
  yellow: {
    dot: "bg-[#ca8a04]",
    badge: "bg-[#fef3c7] text-[#854d0e]",
  },
  green: {
    dot: "bg-[#399653]",
    badge: "bg-[#dff4e3] text-[#28673b]",
  },
  teal: {
    dot: "bg-[#0f766e]",
    badge: "bg-[#ccfbf1] text-[#115e59]",
  },
  blue: {
    dot: "bg-[#4b86d5]",
    badge: "bg-[#e5efff] text-[#315d98]",
  },
  purple: {
    dot: "bg-[#9064c2]",
    badge: "bg-[#efe5ff] text-[#60438d]",
  },
  grey: {
    dot: "bg-[#6b7280]",
    badge: "bg-[#f3f4f6] text-[#4b5563]",
  },
};
