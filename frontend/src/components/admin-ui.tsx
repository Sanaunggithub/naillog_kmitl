"use client";

import { useEffect, type ReactNode } from "react";

/**
 * Shared look for the admin web (hospital admin and system admin).
 * Values come from the system-admin Hospitals and Audit log pages, which are
 * the reference design: warm neutrals, orange primary, 13px-radius cards.
 */
export const ui = {
  pageTitle: "text-[22px] font-semibold leading-[1.2] tracking-[-0.025em] text-[#211b17]",
  pageSubtitle: "mt-[4px] text-[12px] text-[#716a65]",
  primaryButton:
    "inline-flex h-[38px] shrink-0 items-center justify-center gap-[8px] rounded-[11px] bg-[#c75100] px-[16px] text-[11px] font-semibold text-white transition hover:bg-[#ae4700] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c75100] active:bg-[#963d00] disabled:cursor-not-allowed disabled:opacity-60",
  secondaryButton:
    "inline-flex h-[38px] shrink-0 items-center justify-center gap-[8px] rounded-[10px] border border-[#e4dfdb] bg-white px-[14px] text-[11px] font-semibold text-[#211b17] transition hover:bg-[#f7f4f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] disabled:cursor-not-allowed disabled:opacity-50",
  dangerButton:
    "inline-flex h-[38px] shrink-0 items-center justify-center rounded-[10px] bg-[#c84d3d] px-[16px] text-[11px] font-semibold text-white transition hover:bg-[#b34435] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c84d3d] disabled:cursor-not-allowed disabled:opacity-60",
  rowButton:
    "h-[31px] rounded-[8px] border border-[#e4dfdb] bg-white px-[10px] text-[10px] font-semibold text-[#211b17] transition hover:bg-[#f6f3f0] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] disabled:cursor-not-allowed disabled:opacity-50",
  rowDangerButton:
    "h-[31px] rounded-[8px] border border-[#f1c9c2] bg-white px-[10px] text-[10px] font-semibold text-[#c84d3d] transition hover:bg-[#fff5f3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c84d3d] disabled:cursor-not-allowed disabled:opacity-50",
  linkButton:
    "font-semibold text-[#c75100] underline-offset-2 hover:underline focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] disabled:cursor-not-allowed disabled:opacity-50",
  label: "mb-[6px] block text-[11px] font-semibold text-[#625b56]",
  input:
    "h-[39px] w-full rounded-[9px] border border-[#e4dfdb] bg-white px-[12px] text-[12px] text-[#211b17] outline-none transition placeholder:text-[#aaa39d] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15 aria-[invalid=true]:border-[#d14b3f] aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-[#d14b3f]/15",
  textarea:
    "w-full rounded-[9px] border border-[#e4dfdb] bg-white px-[12px] py-[10px] text-[12px] leading-[1.55] text-[#211b17] outline-none transition placeholder:text-[#aaa39d] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15",
  filterSelect:
    "h-[35px] cursor-pointer rounded-[10px] border border-[#e4dfdb] bg-white px-[10px] text-[11px] font-semibold text-[#38322e] outline-none focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15",
  filterLabel: "flex items-center gap-[7px] text-[11px] font-semibold text-[#625b56]",
  chip: (active: boolean) =>
    `h-[30px] rounded-full border px-[11px] text-[10px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] ${
      active
        ? "border-[#211b17] bg-[#211b17] text-white"
        : "border-[#e4dfdb] bg-white text-[#5e5752] hover:border-[#c8bfb8] hover:bg-[#fdfcfa]"
    }`,
  card: "rounded-[13px] border border-[#e5dfdb] bg-white",
  cardTitle: "text-[14px] font-semibold tracking-[-0.01em] text-[#211b17]",
  cardSubtitle: "mt-[3px] text-[11px] text-[#827a74]",
  tableWrap: "overflow-x-auto rounded-[13px] border border-[#e5dfdb] bg-white",
  table: "w-full border-collapse text-left",
  headRow: "h-[36px] border-b border-[#e5dfdb] text-[9px] font-semibold uppercase tracking-[0.08em] text-[#756d67]",
  th: "whitespace-nowrap px-[13px] font-semibold",
  row: "border-b border-[#e5dfdb] last:border-b-0 transition hover:bg-[#fdfcfa]",
  td: "px-[13px] py-[11px] text-[11px] text-[#211b17]",
  tdMuted: "px-[13px] py-[11px] text-[10px] text-[#827a74]",
  badge: "inline-block whitespace-nowrap rounded-full px-[9px] py-[3px] text-[9px] font-semibold capitalize",
  footnote: "mt-[11px] text-[9px] text-[#827a74]",
} as const;

export const badgeTone = {
  green: "bg-[#e3f4e4] text-[#357342]",
  red: "bg-[#ffe8e6] text-[#c4342b]",
  orange: "bg-[#fbebe2] text-[#c75100]",
  blue: "bg-[#e5f0ff] text-[#3475c5]",
  neutral: "bg-[#f1ede9] text-[#625b56]",
  amber: "bg-[#fdf1d8] text-[#9a6200]",
} as const;

export type BadgeTone = keyof typeof badgeTone;

export function Badge({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  return <span className={`${ui.badge} ${badgeTone[tone]}`}>{children}</span>;
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className={ui.pageTitle}>{title}</h1>
        {subtitle && <p className={ui.pageSubtitle}>{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-[8px]">{actions}</div>}
    </header>
  );
}

const noticeTone = {
  success: "border-[#cfe8d2] bg-[#f1faf2] text-[#2f6b3b]",
  error: "border-[#f1c9c2] bg-[#fff5f3] text-[#b3382b]",
  warning: "border-[#f2dcaa] bg-[#fffaf0] text-[#8a5a00]",
  info: "border-[#e5dfdb] bg-[#f7f4f1] text-[#625b56]",
} as const;

/** Inline message banner. Only the children carry the role's text content. */
export function Notice({
  tone,
  role,
  children,
  action,
  className = "mt-[14px]",
}: {
  tone: keyof typeof noticeTone;
  role?: "alert" | "status";
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  if (action) {
    return (
      <div className={`${className} flex flex-wrap items-center justify-between gap-3 rounded-[10px] border px-[13px] py-[9px] text-[11px] ${noticeTone[tone]}`} role={role}>
        <span>{children}</span>
        {action}
      </div>
    );
  }
  return (
    <p className={`${className} rounded-[10px] border px-[13px] py-[9px] text-[11px] ${noticeTone[tone]}`} role={role}>
      {children}
    </p>
  );
}

export function SearchIcon() {
  return (
    <svg aria-hidden="true" className="size-[15px] shrink-0 text-[#746d67]" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" viewBox="0 0 24 24">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </svg>
  );
}

export function SearchField({
  label,
  value,
  onChange,
  placeholder,
  width = "w-[290px]",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  width?: string;
}) {
  return (
    <label className={`flex h-[35px] ${width} max-w-full items-center gap-[9px] rounded-[10px] border border-[#e4dfdb] bg-white px-[12px] focus-within:border-[#c95708] focus-within:ring-2 focus-within:ring-[#c95708]/15`}>
      <SearchIcon />
      <span className="sr-only">{label}</span>
      <input
        className="min-w-0 flex-1 bg-transparent text-[12px] text-[#211b17] outline-none placeholder:text-[#85807c]"
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        type="search"
        value={value}
      />
    </label>
  );
}

/** Pill switch for a boolean filter; the visible text is the accessible label. */
export function ToggleField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-[8px] text-[11px] font-semibold text-[#5e5752]">
      <input checked={checked} className="peer sr-only" onChange={(event) => onChange(event.target.checked)} type="checkbox" />
      <span aria-hidden="true" className="relative h-[20px] w-[34px] rounded-full border border-[#d9d3ce] bg-white transition after:absolute after:left-[3px] after:top-[3px] after:size-[12px] after:rounded-full after:bg-[#bcb5af] after:transition peer-checked:border-[#c75100] peer-checked:bg-[#c75100] peer-checked:after:translate-x-[14px] peer-checked:after:bg-white peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#c95708]" />
      {label}
    </label>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="flex min-h-[100px] items-center justify-center rounded-[13px] border border-dashed border-[#e0d9d4] bg-white px-4 text-center text-[12px] text-[#827a74]">{children}</p>;
}

export function TableSkeleton({ label }: { label: string }) {
  return (
    <div className={`${ui.card} mt-[14px] p-[14px]`} role="status">
      <span className="sr-only">{label}</span>
      <div className="space-y-[10px]">
        {[1, 2, 3, 4].map((row) => <div className="h-[34px] animate-pulse rounded-[8px] bg-[#f1ede9]" key={row} />)}
      </div>
    </div>
  );
}

export function LoadMore({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <div className="mt-[14px] flex justify-center">
      <button className={ui.secondaryButton} disabled={disabled} onClick={onClick} type="button">Load more</button>
    </div>
  );
}

/**
 * Centered modal card with backdrop, Escape-to-close and a round close button.
 * Pass labelledBy for a visible heading id, or label for an accessible name.
 */
export function Modal({
  labelledBy,
  label,
  onClose,
  busy = false,
  width = "w-[520px]",
  children,
}: {
  labelledBy?: string;
  label?: string;
  onClose: () => void;
  busy?: boolean;
  width?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy) onClose(); };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [busy, onClose]);

  return (
    <div aria-label={label} aria-labelledby={labelledBy} aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-[#211b17]/45 px-4 py-6" role="dialog">
      <button aria-hidden="true" className="absolute inset-0 cursor-default" disabled={busy} onClick={onClose} tabIndex={-1} type="button" />
      <div className={`relative z-10 max-h-[calc(100vh-48px)] ${width} max-w-full overflow-y-auto rounded-[17px] bg-white px-[24px] pb-[22px] pt-[22px] shadow-[0_20px_45px_rgba(33,27,23,0.22)]`}>
        <button
          aria-label="Close dialog"
          className="absolute right-[14px] top-[14px] flex size-[27px] items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[17px] leading-none text-[#756d67] transition hover:bg-[#f7f4f1] hover:text-[#211b17] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
          disabled={busy}
          onClick={onClose}
          type="button"
        >
          <span aria-hidden="true" className="-mt-[2px]">×</span>
        </button>
        {children}
      </div>
    </div>
  );
}

export const modalTitle = "pr-10 text-[17px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#211b17]";
export const modalText = "mt-[6px] text-[12px] leading-[1.55] text-[#625b56]";
