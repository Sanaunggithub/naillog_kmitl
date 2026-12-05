import Link from "next/link";
import {
  CLINICAL_HOME_HOSPITAL,
  CLINICAL_HOME_LINKS,
  CLINICAL_HOME_PROFILE,
} from "@/features/clinical-home/data/clinical-home";

type IconName =
  | "calendar"
  | "camera"
  | "chevron"
  | "home"
  | "hospital"
  | "patient"
  | "settings"
  | "switch";

function Icon({ name, className = "size-6" }: { name: IconName; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      {name === "home" && (
        <>
          <path d="m3 10 9-7 9 7" />
          <path d="M5 9v12h14V9M9 21v-7h6v7" />
        </>
      )}
      {name === "calendar" && (
        <>
          <rect height="17" rx="2" width="18" x="3" y="5" />
          <path d="M16 3v4M8 3v4M3 10h18" />
        </>
      )}
      {name === "patient" && (
        <>
          <circle cx="12" cy="8" r="4" />
          <path d="M5 21v-2a7 7 0 0 1 14 0v2" />
        </>
      )}
      {name === "settings" && (
        <>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
        </>
      )}
      {name === "camera" && (
        <>
          <path d="M14 4h-4L8 7H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2-3Z" />
          <circle cx="12" cy="13" r="3.5" />
        </>
      )}
      {name === "hospital" && (
        <>
          <path d="M4 21V7l8-4 8 4v14M9 21v-6h6v6M12 7v5M9.5 9.5h5" />
        </>
      )}
      {name === "switch" && (
        <>
          <path d="m8 8 4-4 4 4M16 16l-4 4-4-4" />
        </>
      )}
      {name === "chevron" && <path d="m9 18 6-6-6-6" />}
    </svg>
  );
}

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
  icon,
  label,
}: {
  description: string;
  icon: "calendar" | "patient" | "settings";
  label: string;
}) {
  return (
    <div className="flex min-h-[100px] items-center gap-[17px] rounded-[20px] border border-[#e5dfdb] bg-white px-[17px] py-[15px] sm:min-h-[104px] sm:px-[20px]">
      <span className="flex size-[58px] shrink-0 items-center justify-center rounded-[16px] bg-[#fde9e1] text-[#e65000]">
        <Icon className="size-[25px]" name={icon} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-semibold leading-[1.3] text-[#211b17] sm:text-[18px]">
          {label}
        </span>
        <span className="mt-[4px] block text-[14px] leading-[1.4] text-[#716a65] sm:text-[15px]">
          {description}
        </span>
      </span>
      <Icon className="size-[21px] shrink-0 text-[#9b928c]" name="chevron" />
    </div>
  );
}

function BottomNavigation() {
  return (
    <nav
      aria-label="Clinical navigation"
      className="fixed inset-x-0 bottom-0 z-10 border-t border-[#e5dfdb] bg-white/95 px-2 pb-[max(10px,env(safe-area-inset-bottom))] pt-[11px] backdrop-blur"
    >
      <div className="mx-auto grid w-full max-w-[1080px] grid-cols-4">
        <Link
          aria-current="page"
          className="flex flex-col items-center gap-[5px] py-[5px] text-[#f15a0a]"
          href="/doctor/home"
        >
          <Icon className="size-[24px]" name="home" />
          <span className="text-[12px] font-medium">Home</span>
        </Link>
        {CLINICAL_HOME_LINKS.map((item) => (
          <div
            aria-label={item.label}
            className="flex flex-col items-center gap-[5px] py-[5px] text-[#928982]"
            key={item.label}
          >
            <Icon className="size-[24px]" name={item.icon} />
            <span className="text-[12px] font-medium">{item.label}</span>
          </div>
        ))}
      </div>
    </nav>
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
            <Icon className="size-[23px]" name="hospital" />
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
            <Icon className="size-[17px]" name="switch" />
          </span>
        </Link>

        <button
          className="mt-[27px] flex min-h-[116px] w-full items-center gap-[18px] rounded-[25px] bg-[#f45b0a] px-[20px] py-[19px] text-left text-white shadow-[0_12px_22px_rgba(181,66,0,0.15)] transition hover:bg-[#e95100] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#c75100] sm:mt-[30px] sm:min-h-[124px] sm:gap-[20px] sm:px-[24px] lg:min-h-[136px]"
          type="button"
        >
          <span className="flex size-[58px] shrink-0 items-center justify-center rounded-[17px] bg-white/25 sm:size-[62px]">
            <Icon className="size-[27px]" name="camera" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[20px] font-semibold leading-[1.3] sm:text-[22px]">
              Log new photos
            </span>
            <span className="mt-[4px] block max-w-[360px] text-[14px] leading-[1.45] text-white/90 sm:text-[16px]">
              Capture and save a patient&apos;s nail images
            </span>
          </span>
          <Icon className="size-[24px] shrink-0" name="chevron" />
        </button>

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
                label={item.label}
              />
            ))}
          </div>
        </section>
      </div>

      <BottomNavigation />
    </main>
  );
}
