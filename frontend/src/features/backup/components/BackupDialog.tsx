"use client";

import { useEffect, type ReactNode } from "react";

interface BackupDialogProps {
  titleId: string;
  title: string;
  description?: string;
  closeDisabled?: boolean;
  onClose: () => void;
  children: ReactNode;
  widthClassName?: string;
}

export function BackupDialog({
  titleId,
  title,
  description,
  closeDisabled = false,
  onClose,
  children,
  widthClassName = "w-[472px]",
}: BackupDialogProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !closeDisabled) onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [closeDisabled, onClose]);

  return (
    <div
      aria-labelledby={titleId}
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#211b17]/45 px-4 py-6"
      role="dialog"
    >
      <button
        aria-label={`Close ${title.toLowerCase()} dialog`}
        className="absolute inset-0 cursor-default"
        onClick={closeDisabled ? undefined : onClose}
        type="button"
      />
      <div className={`relative z-10 max-h-[calc(100vh-48px)] ${widthClassName} max-w-full overflow-y-auto rounded-[17px] bg-white px-[24px] pb-[24px] pt-[22px] shadow-[0_20px_45px_rgba(33,27,23,0.22)]`}>
        <button
          aria-label="Close"
          className="absolute right-[14px] top-[14px] flex size-[27px] items-center justify-center rounded-full border border-[#e5dfdb] text-[17px] leading-none text-[#756d67] transition hover:bg-[#f7f4f1] hover:text-[#211b17]"
          disabled={closeDisabled}
          onClick={onClose}
          type="button"
        >
          <span aria-hidden="true" className="-mt-[2px]">×</span>
        </button>
        <header className="pr-10">
          <h2 className="text-[17px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#211b17]" id={titleId}>
            {title}
          </h2>
          {description && <p className="mt-[4px] text-[11px] leading-[1.45] text-[#827a74]">{description}</p>}
        </header>
        {children}
      </div>
    </div>
  );
}
