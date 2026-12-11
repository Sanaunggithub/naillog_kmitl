import Link from "next/link";
import type { ReactNode } from "react";

export interface LegalSection {
  heading: string;
  body: ReactNode;
}

interface LegalDocumentPageProps {
  title: string;
  sections: LegalSection[];
}

// Placeholder legal page used until the approved Terms of Use and Privacy
// Policy are supplied. The version shown is the one recorded on sign-up.
export function LegalDocumentPage({ title, sections }: LegalDocumentPageProps) {
  const version = process.env.NEXT_PUBLIC_TERMS_VERSION?.trim();

  return (
    <main className="min-h-screen bg-[#faf8f5] px-[22px] py-[28px] sm:px-8 sm:py-8 lg:px-[52px]">
      <header className="mx-auto flex w-full max-w-[760px] items-center gap-[12px]">
        <span
          aria-hidden="true"
          className="flex size-[40px] items-center justify-center rounded-[13px] bg-[#f45b0a]"
        >
          <span className="size-[10px] rounded-full bg-white" />
        </span>
        <span className="text-[24px] font-bold tracking-[-0.04em] text-[#211b17]">
          Naillog
        </span>
      </header>

      <article className="mx-auto mt-8 w-full max-w-[760px] rounded-[17px] border border-[#e5dfdb] bg-white px-6 py-8 sm:px-10">
        <p
          className="rounded-[10px] border border-[#f1c9a8] bg-[#fff6ee] px-4 py-3 text-[13px] leading-[1.5] text-[#8a3a00]"
          role="note"
        >
          Draft placeholder for development. This text has not been approved and
          must be replaced with the official document before production use.
        </p>

        <h1 className="mt-6 text-[28px] font-semibold leading-[1.2] tracking-[-0.03em] text-[#211b17]">
          {title}
        </h1>
        {version && (
          <p className="mt-2 text-[13px] text-[#716a65]">Version {version}</p>
        )}

        <div className="mt-6 space-y-6">
          {sections.map((section) => (
            <section key={section.heading}>
              <h2 className="text-[16px] font-semibold text-[#211b17]">
                {section.heading}
              </h2>
              <div className="mt-2 text-[14px] leading-[1.65] text-[#4f4843]">
                {section.body}
              </div>
            </section>
          ))}
        </div>

        <Link
          className="mt-8 inline-flex text-[14px] font-semibold text-[#d64c00] hover:text-[#ae3e00]"
          href="/"
        >
          Return to Naillog
        </Link>
      </article>
    </main>
  );
}
