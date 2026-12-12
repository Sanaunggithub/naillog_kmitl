"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiClientError, apiPost } from "@/lib/api-client";
import {
  getMe,
  type AuthMeEligibleHospital,
  type AuthRole,
} from "@/features/auth/api/get-me";
import {
  clearLoginChoice,
  readLoginChoice,
} from "@/features/auth/api/clinical-login-choice";
import {
  clearClinicalIdentity,
  getClinicalDisplayName,
  getClinicalRoleLabel,
} from "@/features/clinical-home/hooks/useClinicalIdentity";

const CLINICAL_ROLES: AuthRole[] = ["doctor", "hospital_staff"];

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      /** Login mode exchanges a login ticket (FR-AUTH-05); otherwise the session switches. */
      loginTicket: string | null;
      name: string;
      currentId: string | null;
      hospitals: AuthMeEligibleHospital[];
    };

function BackIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-[20px]"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

function HospitalIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-[21px]"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.7"
      viewBox="0 0 24 24"
    >
      <path d="M4 21V7l8-4 8 4v14M9 21v-6h6v6M12 7v5M9.5 9.5h5" />
    </svg>
  );
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function clinicalOnly<T extends { roles: AuthRole[] }>(hospitals: T[]): T[] {
  return hospitals.filter((hospital) =>
    hospital.roles.some((role) => CLINICAL_ROLES.includes(role)),
  );
}

/**
 * Two uses:
 * - Right after login, for an account with several hospitals: exchanges the
 *   login ticket with /auth/select-hospital to create the session (FR-AUTH-05).
 * - From the app, to move the session to another hospital where the user holds
 *   a clinical role (FR-CTX-06); the backend writes SWITCHED_HOSPITAL (BR-09).
 * The backend re-checks the role and starts as doctor when both are held (FR-AUTH-06).
 */
export default function HospitalSelectionPage() {
  const router = useRouter();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const loginChoice = readLoginChoice();
    if (loginChoice) {
      const hospitals = clinicalOnly(loginChoice.hospitals);
      setState({
        status: "ready",
        loginTicket: loginChoice.loginTicket,
        name: "",
        currentId: null,
        hospitals,
      });
      setSelectedId(hospitals[0]?.id ?? null);
      return;
    }
    setState({ status: "loading" });
    getMe()
      .then((me) => {
        if (cancelled) return;
        const hospitals = clinicalOnly(me.hospitals);
        const currentId = me.hospital?.id ?? null;
        setState({
          status: "ready",
          loginTicket: null,
          name: getClinicalDisplayName(me.user),
          currentId,
          hospitals,
        });
        setSelectedId(
          hospitals.some((hospital) => hospital.id === currentId)
            ? currentId
            : (hospitals[0]?.id ?? null),
        );
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiClientError && error.status === 401) {
          router.replace("/login");
          return;
        }
        setState({
          status: "error",
          message: errorMessage(error, "Couldn't load your hospitals."),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [retryKey, router]);

  const hospitals = state.status === "ready" ? state.hospitals : [];
  const selectedHospital = hospitals.find((hospital) => hospital.id === selectedId);
  const loginTicket = state.status === "ready" ? state.loginTicket : null;
  const isCurrent =
    state.status === "ready" && !loginTicket && selectedId === state.currentId;

  async function handleContinue() {
    if (!selectedHospital) return;
    if (isCurrent) {
      router.push("/doctor/home");
      return;
    }
    setSwitching(true);
    setSwitchError(null);
    try {
      if (loginTicket) {
        await apiPost("/auth/select-hospital", {
          loginTicket,
          hospitalId: selectedHospital.id,
        });
        clearLoginChoice();
      } else {
        await apiPost("/auth/switch-context", { hospitalId: selectedHospital.id });
      }
      clearClinicalIdentity();
      // Full reload so every page re-fetches its data for the new hospital (BR-02).
      window.location.assign("/doctor/home");
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) {
        // An expired or used login ticket also ends up here: sign in again.
        clearLoginChoice();
        router.replace("/login");
        return;
      }
      setSwitchError(errorMessage(error, "Couldn't switch hospital. Please try again."));
      setSwitching(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col bg-[#faf8f5] px-[22px] pb-[26px] pt-[30px] sm:px-8 sm:pb-8 sm:pt-9 md:px-10 md:py-10">
      <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col">
        <Link
          aria-label={loginTicket ? "Back to login" : "Back to home"}
          className="flex size-[46px] shrink-0 items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[#625b56] transition hover:bg-[#f7f4f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
          href={loginTicket ? "/login" : "/doctor/home"}
          onClick={loginTicket ? clearLoginChoice : undefined}
        >
          <BackIcon />
        </Link>

        <section className="mt-[30px] sm:mt-[34px]">
          <h1 className="text-[28px] font-semibold leading-[1.2] tracking-[-0.03em] text-[#211b17] sm:text-[30px]">
            Choose a hospital
          </h1>
          <p className="mt-[9px] max-w-[660px] text-[14px] leading-[1.62] text-[#716a65] sm:text-[15px]">
            {state.status === "ready" && state.name ? `Hi ${state.name}. ` : ""}
            {loginTicket ? "You work at more than one hospital. " : ""}
            You&apos;ll only see patients of the hospital you choose, and you can
            switch again later.
          </p>
        </section>

        {state.status === "loading" && (
          <p className="mt-[24px] text-[14px] text-[#716a65]" role="status">
            Loading your hospitals...
          </p>
        )}

        {state.status === "error" && (
          <div className="mt-[24px] rounded-[16px] border border-[#f3c7bd] bg-[#fff4f1] px-[16px] py-[14px]">
            <p className="text-[14px] text-[#b42318]" role="alert">
              {state.message}
            </p>
            <button
              className="mt-[8px] text-[14px] font-semibold text-[#d64c00] hover:text-[#ae3e00]"
              onClick={() => setRetryKey((key) => key + 1)}
              type="button"
            >
              Retry
            </button>
          </div>
        )}

        {state.status === "ready" && hospitals.length === 0 && (
          <p className="mt-[24px] text-[14px] text-[#716a65]">
            You don&apos;t have a doctor or staff role at any active hospital.
          </p>
        )}

        {hospitals.length > 0 && (
          <div
            aria-label="Hospitals"
            className="mt-[24px] flex flex-col gap-[10px] sm:mt-[26px] sm:gap-[12px]"
            role="radiogroup"
          >
            {hospitals.map((hospital) => {
              const isSelected = hospital.id === selectedId;
              const isCurrentHospital =
                state.status === "ready" && hospital.id === state.currentId;

              return (
                <label
                  className={`relative flex min-h-[96px] cursor-pointer items-center gap-[14px] rounded-[19px] border bg-white px-[15px] py-[13px] transition sm:min-h-[100px] sm:gap-[17px] sm:px-[17px] ${
                    isSelected
                      ? "border-[1.5px] border-[#f45b0a] ring-[3px] ring-[#f45b0a]/10"
                      : "border-[#e5dfdb] hover:border-[#d1c8c2]"
                  }`}
                  key={hospital.id}
                >
                  <input
                    checked={isSelected}
                    className="peer sr-only"
                    disabled={switching}
                    name="hospital"
                    onChange={() => {
                      setSelectedId(hospital.id);
                      setSwitchError(null);
                    }}
                    type="radio"
                    value={hospital.id}
                  />
                  <span
                    aria-hidden="true"
                    className="flex size-[48px] shrink-0 items-center justify-center rounded-[15px] bg-[#fde9e1] text-[#d64c00] sm:size-[50px]"
                  >
                    <HospitalIcon />
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-[8px]">
                      <span className="truncate text-[14px] font-semibold leading-[1.35] text-[#211b17] sm:text-[15px]">
                        {hospital.name}
                      </span>
                      {isCurrentHospital && (
                        <span className="shrink-0 rounded-full bg-[#fde9e1] px-[8px] py-[2px] text-[10px] font-semibold text-[#d64c00]">
                          Current
                        </span>
                      )}
                    </span>
                    <span className="mt-[7px] flex flex-wrap gap-[5px]">
                      {hospital.roles.map((role) => (
                        <span
                          className="rounded-full border border-[#e5dfdb] bg-[#faf8f5] px-[9px] py-[3px] text-[10px] font-semibold leading-[1.2] text-[#625b56]"
                          key={role}
                        >
                          {getClinicalRoleLabel(role)}
                        </span>
                      ))}
                    </span>
                  </span>

                  <span
                    aria-hidden="true"
                    className={`flex size-[22px] shrink-0 items-center justify-center rounded-full border-2 ${
                      isSelected ? "border-[#d94b00]" : "border-[#e5dfdb] bg-white"
                    }`}
                  >
                    {isSelected && <span className="size-[12px] rounded-full bg-[#d94b00]" />}
                  </span>
                </label>
              );
            })}
          </div>
        )}

        <p className="mt-[17px] text-[12px] leading-[1.55] text-[#827a74] sm:text-[13px]">
          Hospital admin work is done on the admin website.
        </p>

        {switchError && (
          <p className="mt-[12px] text-[13px] text-[#b42318]" role="alert">
            {switchError}
          </p>
        )}

        <div className="mt-auto pt-[34px] md:mt-[36px]">
          <button
            className="flex h-[58px] w-full items-center justify-center rounded-[16px] bg-[#d94b00] px-4 text-[15px] font-semibold text-white shadow-[0_8px_16px_rgba(181,66,0,0.14)] transition hover:bg-[#c94300] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#c75100] active:translate-y-px active:bg-[#b83d00] disabled:cursor-not-allowed disabled:opacity-60 sm:h-[60px]"
            disabled={!selectedHospital || switching}
            onClick={() => void handleContinue()}
            type="button"
          >
            {switching
              ? loginTicket
                ? "Signing in..."
                : "Switching..."
              : selectedHospital
                ? `Continue to ${selectedHospital.name}`
                : "Continue"}
          </button>
        </div>
      </div>
    </main>
  );
}
