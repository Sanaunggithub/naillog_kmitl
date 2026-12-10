"use client";

import useClinicalIdentity, {
  getClinicalDisplayName,
} from "@/features/clinical-home/hooks/useClinicalIdentity";

export default function ClinicalHomeGreeting() {
  const { snapshot, retry } = useClinicalIdentity();

  return (
    <section className="mt-[34px] sm:mt-[38px]">
      <p className="text-[16px] leading-[1.4] text-[#716a65] sm:text-[17px]">
        Welcome back,
      </p>
      <h1 className="mt-[3px] text-[28px] font-semibold leading-[1.2] tracking-[-0.025em] text-[#211b17] sm:text-[32px]">
        {snapshot.status === "ready" ? (
          getClinicalDisplayName(snapshot.identity.user)
        ) : snapshot.status === "error" ? (
          <button onClick={retry} type="button">
            Retry
          </button>
        ) : (
          "Loading..."
        )}
      </h1>
    </section>
  );
}
