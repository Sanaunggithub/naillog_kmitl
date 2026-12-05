import { ReactNode } from "react";

function NailIllustration() {
  return (
    <div
      aria-label="Illustration of nail photos compared across visits"
      className="relative aspect-[1/1.02] w-full overflow-hidden rounded-[34px] bg-[#fde9e1] sm:rounded-[42px] md:aspect-[0.94/1] lg:aspect-[1.02/1]"
      role="img"
    >
      <svg
        aria-hidden="true"
        className="absolute inset-0 size-full"
        fill="none"
        viewBox="0 0 600 590"
      >
        <circle
          cx="300"
          cy="285"
          r="235"
          stroke="#f6c4ae"
          strokeWidth="2"
        />
        <circle
          cx="300"
          cy="70"
          r="240"
          stroke="#f6c4ae"
          strokeWidth="2"
        />

        <g transform="rotate(-7 145 260)">
          <rect
            fill="#fff"
            filter="url(#card-shadow)"
            height="225"
            rx="27"
            width="174"
            x="34"
            y="105"
          />
          <rect fill="#a9bdc5" height="153" rx="22" width="146" x="48" y="119" />
          <rect fill="#d5a28a" height="139" rx="58" width="92" x="75" y="131" />
          <path
            d="M92 159c0-15 12-27 28-27s28 12 28 27l-4 55c-1 9-7 14-16 14h-17c-9 0-15-5-16-14l-3-55Z"
            fill="#f3d9d4"
            stroke="#bc897b"
            strokeWidth="1.5"
          />
          <path
            d="M93 158c2-13 13-21 27-21 12 0 23 7 28 18-3 19-17 31-31 31-12 0-22-10-24-28Z"
            fill="#c69a4c"
          />
          <path d="M97 216c9-7 19-9 29-8 9 1 16 4 21 9" fill="#f9eeeb" />
          <text
            fill="#211b17"
            fontFamily="Arial, sans-serif"
            fontSize="16"
            fontWeight="700"
            x="51"
            y="297"
          >
            Feb
          </text>
          <text
            fill="#625b56"
            fontFamily="Arial, sans-serif"
            fontSize="15"
            fontWeight="600"
            x="108"
            y="297"
          >
            Baseline
          </text>
        </g>

        <g transform="rotate(7 455 260)">
          <rect
            fill="#fff"
            filter="url(#card-shadow)"
            height="225"
            rx="27"
            width="174"
            x="392"
            y="105"
          />
          <rect fill="#a9bdc5" height="153" rx="22" width="146" x="406" y="119" />
          <rect fill="#d5a28a" height="139" rx="58" width="92" x="433" y="131" />
          <path
            d="M450 159c0-15 12-27 28-27s28 12 28 27l-4 55c-1 9-7 14-16 14h-17c-9 0-15-5-16-14l-3-55Z"
            fill="#f3d9d4"
            stroke="#bc897b"
            strokeWidth="1.5"
          />
          <path
            d="M451 158c2-13 13-21 27-21 12 0 23 7 28 18-3 19-17 31-31 31-12 0-22-10-24-28Z"
            fill="#c69a4c"
          />
          <path d="M455 216c9-7 19-9 29-8 9 1 16 4 21 9" fill="#f9eeeb" />
          <text
            fill="#211b17"
            fontFamily="Arial, sans-serif"
            fontSize="16"
            fontWeight="700"
            x="427"
            y="297"
          >
            Sep
          </text>
          <text
            fill="#625b56"
            fontFamily="Arial, sans-serif"
            fontSize="15"
            fontWeight="600"
            x="480"
            y="297"
          >
            Latest
          </text>
        </g>

        <g>
          <rect
            fill="#fff"
            filter="url(#card-shadow)"
            height="218"
            rx="26"
            width="164"
            x="218"
            y="193"
          />
          <rect fill="#171310" height="147" rx="20" width="144" x="228" y="203" />
          <circle cx="300" cy="275" fill="#f3d9d4" r="67" />
          <path
            d="M233 260c8-32 31-51 67-58 35 7 58 26 67 58-13-7-25-10-36-10-12 28-51 28-63 0-11 0-22 3-35 10Z"
            fill="#c69a4c"
          />
          <text
            fill="#211b17"
            fontFamily="Arial, sans-serif"
            fontSize="16"
            fontWeight="700"
            x="233"
            y="376"
          >
            Jun
          </text>
          <text
            fill="#625b56"
            fontFamily="Arial, sans-serif"
            fontSize="15"
            fontWeight="600"
            x="309"
            y="376"
          >
            Derm.
          </text>
        </g>

        <g filter="url(#pill-shadow)">
          <rect fill="#fff" height="58" rx="29" width="324" x="35" y="462" />
          <circle cx="66" cy="491" fill="#d64c00" r="18" />
          <rect
            height="17"
            rx="2"
            stroke="#fff"
            strokeWidth="1.8"
            width="17"
            x="57.5"
            y="482.5"
          />
          <path d="M66 483v17" stroke="#fff" strokeWidth="1.6" />
          <text
            fill="#211b17"
            fontFamily="Arial, sans-serif"
            fontSize="16"
            fontWeight="700"
            x="100"
            y="497"
          >
            Compare visits side by side
          </text>
        </g>

        <defs>
          <filter
            colorInterpolationFilters="sRGB"
            height="1.3"
            id="card-shadow"
            width="1.3"
            x="-0.15"
            y="-0.1"
          >
            <feDropShadow
              dx="0"
              dy="12"
              floodColor="#725244"
              floodOpacity="0.13"
              stdDeviation="10"
            />
          </filter>
          <filter
            colorInterpolationFilters="sRGB"
            height="1.8"
            id="pill-shadow"
            width="1.2"
            x="-0.1"
            y="-0.3"
          >
            <feDropShadow
              dx="0"
              dy="8"
              floodColor="#725244"
              floodOpacity="0.12"
              stdDeviation="8"
            />
          </filter>
        </defs>
      </svg>
    </div>
  );
}

function BrandMark() {
  return (
    <div className="inline-flex items-center gap-[14px]" aria-label="Naillog">
      <span className="flex size-[49px] items-center justify-center rounded-[16px] bg-[#f45b0a] sm:size-[54px] sm:rounded-[17px]">
        <span className="size-[13px] rounded-full bg-white" />
      </span>
      <span className="text-[30px] font-bold tracking-[-0.04em] text-[#211b17] sm:text-[32px]">
        Naillog
      </span>
    </div>
  );
}

function InvitationNote() {
  return (
    <div className="flex items-start gap-[15px] rounded-[20px] border border-[#e5dfdb] bg-white px-[20px] py-[17px] sm:px-[23px] sm:py-[19px]">
      <svg
        aria-hidden="true"
        className="mt-[2px] size-[22px] shrink-0 text-[#d64c00]"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
        viewBox="0 0 24 24"
      >
        <rect height="16" rx="2" width="20" x="2" y="4" />
        <path d="m3 6 9 7 9-7" />
      </svg>
      <p className="text-[15px] leading-[1.55] text-[#716a65] sm:text-[16px]">
        <span className="font-semibold text-[#211b17]">New to Naillog?</span>{" "}
        Accounts are created by invitation from your hospital admin. Open the
        link in your invitation email to sign up.
      </p>
    </div>
  );
}

function LoginButton() {
  return (
    <button
      className="flex h-[76px] w-full items-center justify-center rounded-[21px] bg-[#d94b00] text-[19px] font-semibold text-white shadow-[0_12px_24px_rgba(181,66,0,0.16)] transition hover:bg-[#c94300] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#c75100] active:translate-y-px active:bg-[#b83d00] md:h-[68px] md:max-w-[480px]"
      type="button"
    >
      Log in
    </button>
  );
}

function MainCopy() {
  return (
    <section className="flex flex-col md:py-8">
      <h1 className="max-w-[620px] text-[40px] font-semibold leading-[1.16] tracking-[-0.04em] text-[#211b17] sm:text-[46px] md:text-[48px] lg:text-[58px]">
        Every nail, every visit, in one place.
      </h1>
      <p className="mt-[17px] max-w-[540px] text-[18px] leading-[1.55] text-[#716a65] sm:text-[19px] md:text-[18px] lg:text-[20px]">
        Capture clinical and dermoscope photos by finger and toe, then track
        changes over time.
      </p>

      <div className="mt-[34px] flex flex-col gap-[14px] sm:mt-[40px] md:mt-[42px]">
        <LoginButton />
        <InvitationNote />
      </div>
    </section>
  );
}

export default function ClinicalWelcomePage() {
  const heroArtwork: ReactNode = <NailIllustration />;

  return (
    <main className="min-h-screen bg-[#faf8f5]">
      <div className="mx-auto flex min-h-screen w-full max-w-[1440px] flex-col px-[22px] pb-[30px] pt-[30px] sm:px-8 sm:pb-10 sm:pt-9 lg:px-[64px] lg:py-[42px]">
        <header className="shrink-0">
          <BrandMark />
        </header>

        <div className="mt-[32px] grid flex-1 grid-rows-[auto_auto] gap-[40px] sm:mt-[34px] sm:gap-[46px] md:mt-[30px] md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:grid-rows-1 md:items-center md:gap-10 lg:gap-[72px]">
          <div className="order-1 mx-auto w-full max-w-[620px] md:order-2 md:max-w-none">
            {heroArtwork}
          </div>

          <div className="order-2 md:order-1">
            <MainCopy />
          </div>
        </div>
      </div>
    </main>
  );
}
