import Link from "next/link";
import {
  CLINICAL_HOME_HOSPITAL,
  CLINICAL_HOME_LINKS,
  CLINICAL_HOME_PROFILE,
} from "@/features/clinical-home/data/clinical-home";
import ClinicalBottomNavigation from "@/features/clinical-home/components/ClinicalBottomNavigation";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";

function BrandMark() {
  return (
    <div className="inline-flex items-center gap-[12px]">
      <span className="flex size-[42px] items-center justify-center rounded-[13px] bg-[#f45b0a] sm:size-[46px]">
        <span className="size-[11px] rounded-full bg-white" />
      </span>
      <span className="text-[26px] font-bold tracking-[-0.04em] text-[#211b17] sm:text-[27px]">
        Naillog
      </span>
    </div>
  );
}

function QuickLinkCard({
  description,
  href,
  icon,
  label,
}: {
  description: string;
  icon: "calendar" | "patient" | "settings";
  label: string;
  href?: string;
}) {
  const className =
    "flex min-h-[100px] items-center gap-[17px] rounded-[20px] border border-[#e5dfdb] bg-white px-[17px] py-[15px] transition sm:min-h-[104px] sm:px-[20px]";
  const content = (
    <>
      <span className="flex size-[58px] shrink-0 items-center justify-center rounded-[16px] bg-[#fde9e1] text-[#e65000]">
        <ClinicalIcon className="size-[25px]" name={icon} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-semibold leading-[1.3] text-[#211b17] sm:text-[18px]">
          {label}
        </span>
        <span className="mt-[4px] block text-[14px] leading-[1.4] text-[#716a65] sm:text-[15px]">
          {description}
        </span>
      </span>
      <ClinicalIcon
        className="size-[21px] shrink-0 text-[#9b928c]"
        name="chevron"
      />
    </>
  );

  return href ? (
    <Link className={className} href={href}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}

export default function ClinicalHomePage() {
  return (
    <main className="min-h-screen bg-[#faf8f5] pb-[106px] sm:pb-[112px]">
      <div className="mx-auto w-full max-w-[1120px] px-6 pb-8 pt-[30px] sm:px-8 sm:pt-9 lg:px-12 lg:pt-[40px]">
        <header className="flex items-center justify-between">
          <BrandMark />
          <div
            aria-label={`Signed in as ${CLINICAL_HOME_PROFILE.displayName}`}
            className="flex size-[48px] items-center justify-center rounded-full bg-[#f45b0a] text-[16px] font-semibold text-white sm:size-[52px]"
          >
            {CLINICAL_HOME_PROFILE.initials}
          </div>
        </header>

        <section className="mt-[34px] sm:mt-[38px]">
          <p className="text-[16px] leading-[1.4] text-[#716a65] sm:text-[17px]">
            Welcome back,
          </p>
          <h1 className="mt-[3px] text-[28px] font-semibold leading-[1.2] tracking-[-0.025em] text-[#211b17] sm:text-[32px]">
            {CLINICAL_HOME_PROFILE.displayName}
          </h1>
        </section>

        <Link
          className="mt-[21px] flex min-h-[76px] items-center gap-[15px] rounded-[19px] border border-[#e5dfdb] bg-white px-[15px] py-[13px] transition hover:border-[#d1c8c2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:mt-[24px] sm:min-h-[82px] sm:gap-[17px] sm:px-[18px]"
          href="/choose-hospital"
        >
          <span className="flex size-[47px] shrink-0 items-center justify-center rounded-[15px] bg-[#fde9e1] text-[#e65000] sm:size-[50px]">
            <ClinicalIcon className="size-[23px]" name="hospital" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[16px] font-semibold leading-[1.35] text-[#211b17] sm:text-[17px]">
              {CLINICAL_HOME_HOSPITAL.name}
            </span>
            <span className="mt-[2px] block text-[13px] leading-[1.35] text-[#716a65] sm:text-[14px]">
              Working as {CLINICAL_HOME_HOSPITAL.role}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-[7px] text-[14px] font-semibold text-[#d94b00] sm:text-[15px]">
            Switch
            <ClinicalIcon className="size-[17px]" name="switch" />
          </span>
        </Link>

        <Link
          className="mt-[27px] flex min-h-[116px] w-full items-center gap-[18px] rounded-[25px] bg-[#f45b0a] px-[20px] py-[19px] text-left text-white shadow-[0_12px_22px_rgba(181,66,0,0.15)] transition hover:bg-[#e95100] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#c75100] sm:mt-[30px] sm:min-h-[124px] sm:gap-[20px] sm:px-[24px] lg:min-h-[136px]"
          href="/doctor/photo-logs/new"
        >
          <span className="flex size-[58px] shrink-0 items-center justify-center rounded-[17px] bg-white/25 sm:size-[62px]">
            <ClinicalIcon className="size-[27px]" name="camera" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[20px] font-semibold leading-[1.3] sm:text-[22px]">
              Log new photos
            </span>
            <span className="mt-[4px] block max-w-[360px] text-[14px] leading-[1.45] text-white/90 sm:text-[16px]">
              Capture and save a patient&apos;s nail images
            </span>
          </span>
          <ClinicalIcon className="size-[24px] shrink-0" name="chevron" />
        </Link>

        <section className="mt-[36px] sm:mt-[40px]" aria-labelledby="go-to-heading">
          <h2
            className="mb-[15px] text-[13px] font-bold uppercase tracking-[0.1em] text-[#918982]"
            id="go-to-heading"
          >
            Go to
          </h2>
          <div className="grid gap-[12px] sm:gap-[14px] md:grid-cols-2 lg:grid-cols-3">
            {CLINICAL_HOME_LINKS.map((item) => (
              <QuickLinkCard
                description={item.description}
                icon={item.icon}
                key={item.label}
                href={item.href}
                label={item.label}
              />
            ))}
          </div>
        </section>
      </div>

      <ClinicalBottomNavigation active="home" />
    </main>
  );
}
