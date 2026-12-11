"use client";

import { useEffect, useRef, useState } from "react";
import { apiGet, apiPost } from "@/lib/api-client";

type MeHospital = { id: string; name: string; roles: string[] };
type MeResponse = { hospital: { id: string } | null; hospitals: MeHospital[] };

/**
 * Lets a hospital admin move their session to another hospital where they also
 * hold an active hospital-admin role (FR-CTX-06). The backend re-checks the role
 * and writes the SWITCHED_HOSPITAL audit entry (BR-09).
 */
export function HospitalSwitcher({ label }: { label: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [switchingTo, setSwitchingTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hospitals, setHospitals] = useState<MeHospital[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  async function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    setLoading(true);
    setError(null);
    try {
      const me = await apiGet<MeResponse>("/auth/me");
      setCurrentId(me.hospital?.id ?? null);
      setHospitals(
        me.hospitals.filter((hospital) => hospital.roles.includes("hospital_admin")),
      );
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Couldn't load your hospitals. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function switchTo(hospitalId: string) {
    if (hospitalId === currentId) {
      setOpen(false);
      return;
    }
    setSwitchingTo(hospitalId);
    setError(null);
    try {
      await apiPost("/auth/switch-context", { hospitalId });
      // Full reload so every page re-fetches its data for the new hospital (BR-02).
      window.location.assign(window.location.pathname);
    } catch (switchError) {
      setError(
        switchError instanceof Error
          ? switchError.message
          : "Couldn't switch hospital. Please try again.",
      );
      setSwitchingTo(null);
    }
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        aria-expanded={open}
        aria-haspopup="listbox"
        className="mt-[5px] text-[11px] font-semibold text-[#f29a6d] transition hover:text-[#ffb28a] focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f29a6d]"
        onClick={() => void toggle()}
        type="button"
      >
        {label} <span aria-hidden="true">⌃</span>
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-full z-20 mt-[6px] rounded-[10px] border border-[#3b332d] bg-[#2a231e] p-[5px] shadow-lg">
          {loading && (
            <p className="px-[8px] py-[6px] text-[11px] text-[#c8beb7]" role="status">
              Loading hospitals...
            </p>
          )}
          {error && (
            <p className="px-[8px] py-[6px] text-[11px] text-[#f3a18a]" role="alert">
              {error}
            </p>
          )}
          {!loading && !error && hospitals.length <= 1 && (
            <p className="px-[8px] py-[6px] text-[11px] text-[#c8beb7]">
              You are a hospital admin at this hospital only.
            </p>
          )}
          {!loading && hospitals.length > 1 && (
            <ul aria-label="Your hospitals" role="listbox">
              {hospitals.map((hospital) => {
                const isCurrent = hospital.id === currentId;
                return (
                  <li aria-selected={isCurrent} key={hospital.id} role="option">
                    <button
                      className={`flex w-full items-center justify-between gap-2 rounded-[7px] px-[8px] py-[6px] text-left text-[11px] transition hover:bg-[#38312b] disabled:cursor-wait disabled:opacity-60 ${
                        isCurrent ? "font-semibold text-white" : "text-[#d1cbc6]"
                      }`}
                      disabled={switchingTo !== null}
                      onClick={() => void switchTo(hospital.id)}
                      type="button"
                    >
                      <span className="truncate">{hospital.name}</span>
                      {isCurrent && <span className="text-[9px] text-[#f29a6d]">Current</span>}
                      {switchingTo === hospital.id && (
                        <span className="text-[9px] text-[#c8beb7]">Switching...</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
