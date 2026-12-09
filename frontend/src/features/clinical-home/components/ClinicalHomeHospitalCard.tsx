"use client";

import Link from "next/link";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import useClinicalIdentity, {
  getClinicalRoleLabel,
} from "@/features/clinical-home/hooks/useClinicalIdentity";

export default function ClinicalHomeHospitalCard() {
  const { snapshot, retry } = useClinicalIdentity();

  return (
    <>
      <Link
        className="mt-[21px] flex min-h-[76px] items-center gap-[15px] rounded-[19px] border border-[#e5dfdb] bg-white px-[15px] py-[13px] transition hover:border-[#d1c8c2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:mt-[24px] sm:min-h-[82px] sm:gap-[17px] sm:px-[18px]"
        href="/choose-hospital"
      >
        <span className="flex size-[47px] shrink-0 items-center justify-center rounded-[15px] bg-[#fde9e1] text-[#e65000] sm:size-[50px]">
          <ClinicalIcon className="size-[23px]" name="hospital" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] font-semibold leading-[1.35] text-[#211b17] sm:text-[17px]">
            {snapshot.status === "ready"
              ? snapshot.identity.hospital?.name ?? "No current hospital"
              : snapshot.status === "error"
                ? "Unable to load hospital"
                : "Loading..."}
          </span>
          <span className="mt-[2px] block text-[13px] leading-[1.35] text-[#716a65] sm:text-[14px]">
            {snapshot.status === "ready"
              ? `Working as ${getClinicalRoleLabel(snapshot.identity.role)}`
              : snapshot.status === "error"
                ? ""
                : "Loading role..."}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-[7px] text-[14px] font-semibold text-[#d94b00] sm:text-[15px]">
          Switch
          <ClinicalIcon className="size-[17px]" name="switch" />
        </span>
      </Link>
      {snapshot.status === "error" && (
        <button onClick={retry} type="button">
          Retry
        </button>
      )}
    </>
  );
}
