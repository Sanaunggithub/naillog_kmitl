import type { ReactNode } from "react";

type AuthSplitLayoutProps = {
  eyebrow: string;
  headline: string;
  description: string;
  domain: string;
  children: ReactNode;
};

export default function AuthSplitLayout({
  eyebrow,
  headline,
  description,
  domain,
  children,
}: AuthSplitLayoutProps) {
  return (
    <main className="min-h-screen bg-[#faf8f5] md:grid md:grid-cols-[40.75%_1fr]">
      <section
        aria-label="About Naillog"
        className="flex min-h-[390px] flex-col justify-between bg-[#211a15] px-8 py-8 text-white sm:px-12 sm:py-11 md:min-h-screen"
      >
        <a
          aria-label="Naillog home"
          className="inline-flex w-fit items-center gap-2.5 text-[17px] font-semibold tracking-[-0.03em]"
          href="/"
        >
          <span
            aria-hidden="true"
            className="flex size-7 items-center justify-center rounded-[9px] bg-[#e76c28]"
          >
            <span className="size-2 rounded-full bg-white" />
          </span>
          Naillog
        </a>

        <div className="max-w-[440px] py-10 md:py-0">
          <p className="mb-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#f29a6d]">
            {eyebrow}
          </p>
          <h1 className="text-[30px] font-semibold leading-[1.2] tracking-[-0.025em] sm:text-[32px]">
            {headline}
          </h1>
          <p className="mt-4 max-w-[410px] text-[14px] leading-[1.55] text-[#c8c0bb]">
            {description}
          </p>
        </div>

        <p className="text-[11px] text-[#a69d97]">{domain}</p>
      </section>

      <section
        aria-label="Sign in"
        className="flex min-h-[560px] items-center justify-center px-6 py-16 sm:px-10 md:min-h-screen"
      >
        {children}
      </section>
    </main>
  );
}
