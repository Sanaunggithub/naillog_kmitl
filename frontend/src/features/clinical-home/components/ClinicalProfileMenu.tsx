"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiPost } from "@/lib/api-client";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import useClinicalIdentity, {
  getClinicalDisplayName,
  getClinicalInitials,
} from "@/features/clinical-home/hooks/useClinicalIdentity";

export default function ClinicalProfileMenu() {
  const router = useRouter();
  const { snapshot } = useClinicalIdentity();
  const [isHovered, setIsHovered] = useState(false);
  const [isPinnedOpen, setIsPinnedOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isOpen = isHovered || isPinnedOpen;

  async function handleSignOut() {
    setIsSigningOut(true);
    setIsPinnedOpen(true);
    setError(null);

    try {
      await apiPost<{ success: true }>("/auth/logout", {});
      router.replace("/login");
      router.refresh();
    } catch (signOutError) {
      setError(
        signOutError instanceof Error
          ? signOutError.message
          : "Unable to sign out. Please try again.",
      );
      setIsSigningOut(false);
    }
  }

  return (
    <div
      className="relative"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setIsPinnedOpen(false);
        }
      }}
    >
      <button
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label={
          snapshot.status === "ready"
            ? `Signed in as ${getClinicalDisplayName(snapshot.identity.user)}`
            : "Signed in"
        }
        className="flex size-[48px] items-center justify-center rounded-full bg-[#f45b0a] text-[16px] font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:size-[52px]"
        onClick={() => setIsPinnedOpen((open) => !open)}
        type="button"
      >
        {snapshot.status === "ready"
          ? getClinicalInitials(snapshot.identity.user)
          : "..."}
      </button>

      {isOpen && (
        <div
          className="absolute right-0 top-full z-20 min-w-[160px] rounded-xl border border-[#e5dfdb] bg-white p-2 shadow-lg"
          role="menu"
        >
          <button
            className="flex w-full items-center gap-[10px] rounded-lg px-3 py-2 text-left text-[14px] font-medium text-[#211b17] hover:bg-[#faf8f5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c95708] disabled:cursor-wait disabled:opacity-60"
            disabled={isSigningOut}
            onClick={handleSignOut}
            role="menuitem"
            type="button"
          >
            <ClinicalIcon className="size-[16px] shrink-0" name="logout" />
            <span>{isSigningOut ? "Signing out..." : "Sign out"}</span>
          </button>
          {error && (
            <p className="px-3 py-2 text-[12px] leading-5 text-[#b42318]" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
