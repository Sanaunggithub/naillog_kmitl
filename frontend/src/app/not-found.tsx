import Link from "next/link";

function BrandMark() {
  return (
    <span
      aria-hidden="true"
      className="flex size-[44px] items-center justify-center rounded-[14px] bg-[#f45b0a] sm:size-[48px] sm:rounded-[15px]"
    >
      <span className="size-[11px] rounded-full bg-white" />
    </span>
  );
}

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col bg-[#faf8f5] px-[22px] py-[28px] sm:px-8 sm:py-8 lg:px-[52px]">
      <header className="mx-auto flex w-full max-w-[1280px] items-center gap-[12px]">
        <BrandMark />
        <span className="text-[27px] font-bold tracking-[-0.04em] text-[#211b17] sm:text-[28px]">
          Naillog
        </span>
      </header>

      <section className="mx-auto flex w-full max-w-[560px] flex-1 flex-col items-center justify-center py-16 text-center">
        <div
          aria-hidden="true"
          className="flex size-[76px] items-center justify-center rounded-[24px] bg-[#fde9e1] text-[#d64c00]"
        >
          <svg
            className="size-[36px]"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.8"
            viewBox="0 0 24 24"
          >
            <path d="M4 5h16v14H4z" />
            <path d="M9 10h.01M15 10h.01M9 15c1.7-1.3 4.3-1.3 6 0" />
          </svg>
        </div>

        <p className="mt-[30px] text-[13px] font-bold uppercase tracking-[0.12em] text-[#d64c00]">
          Error 404
        </p>
        <h1 className="mt-[10px] text-[34px] font-semibold leading-[1.15] tracking-[-0.035em] text-[#211b17] sm:text-[42px]">
          Page not found
        </h1>
        <p className="mt-[14px] max-w-[440px] text-[16px] leading-[1.6] text-[#716a65] sm:text-[17px]">
          We couldn&apos;t find the page you were looking for. It may have been
          moved or the address may be incorrect.
        </p>

        <Link
          className="mt-[30px] flex min-h-[56px] w-full max-w-[280px] items-center justify-center rounded-[16px] bg-[#d94b00] px-6 text-[16px] font-semibold text-white shadow-[0_8px_16px_rgba(181,66,0,0.14)] transition hover:bg-[#c94300] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#c75100] active:translate-y-px active:bg-[#b83d00]"
          href="/"
        >
          Return to Naillog
        </Link>
      </section>
    </main>
  );
}
