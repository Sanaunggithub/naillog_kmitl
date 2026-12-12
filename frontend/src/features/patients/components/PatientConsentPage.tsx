"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type PointerEvent } from "react";
import { ApiClientError } from "@/lib/api-client";
import { getCurrentConsentStatement } from "@/features/consent/api/consent";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import useClinicalIdentity from "@/features/clinical-home/hooks/useClinicalIdentity";
import { usePatientCreation } from "@/features/patients/components/PatientCreationProvider";
import {
  hasPatientDraftErrors,
  NATIONALITY_ERROR,
  toNationalityCode,
  patientHnToSend,
  validatePatientDraft,
} from "@/features/patients/patient-draft-validation";
import {
  createPatient,
  uploadPatientPhoto,
} from "@/features/patients/api/patients";

function getSignatureImage(signaturePaths: string[], activePath: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 1000;
  canvas.height = 300;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to prepare the signature image.");

  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = "#211b17";
  context.lineWidth = 7;
  context.lineCap = "round";
  context.lineJoin = "round";

  const paths = activePath.includes(" L ")
    ? [...signaturePaths, activePath]
    : signaturePaths;
  paths.forEach((path) => context.stroke(new Path2D(path)));

  const image = canvas.toDataURL("image/png").split(",")[1];
  if (!image) throw new Error("Unable to prepare the signature image.");
  return image;
}

function getNationalityCode(value: string) {
  const code = toNationalityCode(value);
  if (code === undefined) throw new Error(NATIONALITY_ERROR);
  return code ?? undefined;
}

function getMobilePhone(value: string) {
  const phone = value.trim();
  if (!phone) return undefined;
  if (phone.startsWith("+")) return phone;
  return `+66 ${phone.replace(/^0/, "")}`;
}

function getErrorMessage(
  error: unknown,
  fallback = "Could not save this patient. Please try again.",
) {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof Error) return error.message;
  return fallback;
}

export default function PatientConsentPage() {
  const router = useRouter();
  const { snapshot, retry: retryIdentity } = useClinicalIdentity();
  const { draft, restored, clearDraft } = usePatientCreation();
  const [signaturePaths, setSignaturePaths] = useState<string[]>([]);
  const [activePath, setActivePath] = useState("");
  const [isDrawing, setIsDrawing] = useState(false);
  const [statement, setStatement] = useState<{
    version: string;
    text: string;
  } | null>(null);
  const [statementLoading, setStatementLoading] = useState(true);
  const [statementError, setStatementError] = useState("");
  const [statementRetry, setStatementRetry] = useState(0);
  const [submitError, setSubmitError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [savedPatientId, setSavedPatientId] = useState<string | null>(null);

  useEffect(() => {
    if (snapshot.status === "loading") {
      setStatementLoading(true);
      return;
    }
    if (snapshot.status !== "ready") {
      setStatementLoading(false);
      setStatementError("Unable to verify your clinical session.");
      return;
    }

    let active = true;
    setStatementLoading(true);
    setStatementError("");
    setStatement(null);
    getCurrentConsentStatement()
      .then((response) => {
        const text = response.translations.en;
        if (!text?.trim()) {
          throw new Error(
            "The hospital's published English consent statement is unavailable.",
          );
        }
        if (active) setStatement({ version: response.version, text });
      })
      .catch((error: unknown) => {
        if (active) setStatementError(getErrorMessage(error));
      })
      .finally(() => {
        if (active) setStatementLoading(false);
      });

    return () => {
      active = false;
    };
  }, [snapshot.status, statementRetry]);

  const patientName = `${draft.firstName} ${draft.lastName}`.trim();
  const hospitalNumber = draft.hospitalNumber.trim();
  const initials =
    patientName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "?";
  const hasSignature =
    signaturePaths.length > 0 || activePath.includes(" L ");
  const identityReady = snapshot.status === "ready";
  // A reload or a direct visit can arrive without step 1's details; never
  // send an empty or invalid patient to the API.
  const draftValid = !hasPatientDraftErrors(validatePatientDraft(draft));
  const currentDate = new Date();
  const displayedDate = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Bangkok",
  }).format(currentDate);
  const dateParts = new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Bangkok",
  }).formatToParts(currentDate);
  const dateTime = [
    dateParts.find((part) => part.type === "year")?.value,
    dateParts.find((part) => part.type === "month")?.value,
    dateParts.find((part) => part.type === "day")?.value,
  ].join("-");

  function getPoint(event: PointerEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.round(((event.clientX - bounds.left) / bounds.width) * 1000),
      y: Math.round(((event.clientY - bounds.top) / bounds.height) * 300),
    };
  }

  function startSignature(event: PointerEvent<SVGSVGElement>) {
    if (isSubmitting || (event.pointerType === "mouse" && event.button !== 0)) {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = getPoint(event);
    setActivePath(`M ${point.x} ${point.y}`);
    setIsDrawing(true);
    setSubmitError("");
  }

  function drawSignature(event: PointerEvent<SVGSVGElement>) {
    if (!isDrawing || isSubmitting) return;
    const point = getPoint(event);
    setActivePath((path) => `${path} L ${point.x} ${point.y}`);
  }

  function finishSignature() {
    if (activePath.includes(" L ")) {
      setSignaturePaths((paths) => [...paths, activePath]);
    }
    setActivePath("");
    setIsDrawing(false);
  }

  function clearSignature() {
    if (isSubmitting) return;
    setSignaturePaths([]);
    setActivePath("");
    setIsDrawing(false);
    setSubmitError("");
  }

  async function submitConsent() {
    if (
      !statement ||
      !hasSignature ||
      !draftValid ||
      isSubmitting ||
      savedPatientId
    ) {
      return;
    }

    setSubmitError("");
    setIsSubmitting(true);
    try {
      if (draft.profilePhoto && draft.profilePhoto.size > 25 * 1024 * 1024) {
        throw new Error("The patient photo must be 25 MB or smaller.");
      }
      if (
        draft.profilePhoto?.type &&
        !["image/jpeg", "image/png", "image/heic", "image/heif"].includes(
          draft.profilePhoto.type,
        )
      ) {
        throw new Error("Patient photos must be JPEG, PNG, or HEIC images.");
      }
      const nationality = getNationalityCode(draft.nationality);
      const gender =
        draft.gender === "Male"
          ? "male"
          : draft.gender === "Female"
            ? "female"
            : draft.gender === "Other"
              ? "other"
              : undefined;
      const patientHn = patientHnToSend(draft);
      const createdPatient = await createPatient({
        ...(patientHn ? { patientHn } : {}),
        firstName: draft.firstName.trim(),
        lastName: draft.lastName.trim(),
        ...(gender ? { gender } : {}),
        ...(draft.dateOfBirth ? { dateOfBirth: draft.dateOfBirth } : {}),
        ...(nationality ? { nationality } : {}),
        ...(draft.phone.trim()
          ? { mobilePhone: getMobilePhone(draft.phone) }
          : {}),
        ...(draft.email.trim() ? { email: draft.email.trim() } : {}),
        consent: {
          language: "en",
          signatureImage: getSignatureImage(signaturePaths, activePath),
          signerName: `${draft.firstName.trim()} ${draft.lastName.trim()}`,
          signerRole: "patient",
        },
      });
      clearDraft();
      if (draft.profilePhoto) {
        try {
          await uploadPatientPhoto(createdPatient.id, draft.profilePhoto);
        } catch (error) {
          setSavedPatientId(createdPatient.id);
          setSubmitError(
            `Patient and signed consent were saved, but the profile photo could not be uploaded. ${getErrorMessage(
              error,
              "Try uploading it again from the patient record.",
            )}`,
          );
          return;
        }
      }
      router.replace(`/doctor/patients/${createdPatient.id}`);
    } catch (error) {
      setSubmitError(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  function retryConsentStatement() {
    if (snapshot.status !== "ready") {
      retryIdentity();
      return;
    }
    setStatementRetry((attempt) => attempt + 1);
  }

  return (
    <main className="min-h-screen bg-[#faf8f5] pb-[126px] sm:pb-[136px]">
      <div className="mx-auto w-full max-w-[960px] px-6 pb-8 pt-[26px] sm:px-8 sm:pt-[32px] lg:px-12 lg:pt-[40px]">
        <header className="flex items-center gap-[15px] sm:gap-[17px]">
          <Link
            aria-label="Back to patient details"
            className="flex size-[48px] shrink-0 items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[#625b56] transition hover:bg-[#f7f4f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
            href="/doctor/patients/new"
          >
            <ClinicalIcon className="size-[21px]" name="back" />
          </Link>
          <div>
            <p className="text-[13px] font-medium leading-[1.4] text-[#827a74] sm:text-[14px]">
              Step 2 of 2 <span className="mx-[7px]">·</span>
              <span className="font-semibold text-[#d94b00]">Consent</span>
            </p>
            <h1 className="mt-[3px] text-[21px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#211b17] sm:text-[23px]">
              Please read and sign
            </h1>
          </div>
        </header>

        <section
          aria-label="New patient"
          className="mt-[22px] flex min-h-[68px] items-center gap-[12px] rounded-[17px] border border-[#e5dfdb] bg-white px-[13px] py-[11px] sm:mt-[24px] sm:gap-[14px] sm:px-[16px]"
        >
          <span className="flex size-[42px] shrink-0 items-center justify-center rounded-full bg-[#fde9e1] text-[14px] font-semibold text-[#d94b00]">
            {initials}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-semibold leading-[1.35] text-[#211b17] sm:text-[16px]">
              {patientName || "New patient"}
            </span>
            <span className="mt-[2px] block text-[13px] leading-[1.35] text-[#827a74] sm:text-[14px]">
              {hospitalNumber || "HN assigned on save"}{" "}
              <span className="mx-[4px]">·</span> New patient
            </span>
          </span>
        </section>

        {restored && !draftValid && (
          <div
            className="mt-[14px] rounded-[14px] border border-[#f1c7c1] bg-[#fff7f5] px-4 py-3 text-[14px] leading-[1.5] text-[#a12d20]"
            role="alert"
          >
            The patient&apos;s details are missing or incomplete.{" "}
            <Link
              className="font-semibold underline"
              href="/doctor/patients/new"
            >
              Go back to step 1
            </Link>{" "}
            to check the HN and name before signing.
          </div>
        )}

        <article className="mt-[18px] rounded-[23px] border border-[#e5dfdb] bg-white px-[18px] py-[19px] sm:mt-[20px] sm:px-[23px] sm:py-[22px]">
          <h2 className="text-[19px] font-semibold leading-[1.35] text-[#211b17] sm:text-[21px]">
            Hospital consent statement
          </h2>
          {statement && (
            <p className="mt-[5px] text-[13px] leading-[1.4] text-[#827a74]">
              Published version {statement.version}
            </p>
          )}
          {statementLoading ? (
            <p
              aria-live="polite"
              className="mt-[10px] text-[15px] leading-[1.55] text-[#625b56] sm:text-[17px]"
            >
              Loading the hospital&apos;s consent statement…
            </p>
          ) : statementError ? (
            <div className="mt-[10px]">
              <p
                className="text-[15px] leading-[1.55] text-[#a12d20] sm:text-[17px]"
                role="alert"
              >
                {statementError}
              </p>
              <button
                className="mt-3 text-[14px] font-semibold text-[#d94b00] underline"
                onClick={retryConsentStatement}
                type="button"
              >
                Try again
              </button>
            </div>
          ) : statement ? (
            <p className="mt-[10px] whitespace-pre-wrap text-[15px] leading-[1.55] text-[#625b56] sm:text-[17px]">
              {statement.text}
            </p>
          ) : (
            <p
              className="mt-[10px] text-[15px] leading-[1.55] text-[#a12d20] sm:text-[17px]"
              role="alert"
            >
              The published consent statement could not be loaded.
            </p>
          )}
        </article>

        <section aria-labelledby="signature-heading" className="mt-[23px]">
          <h2
            className="mb-[11px] text-[13px] font-bold uppercase tracking-[0.1em] text-[#827a74] sm:mb-[13px]"
            id="signature-heading"
          >
            Patient signature
          </h2>
          <div
            aria-label="Sign here with your finger"
            className="relative h-[190px] overflow-hidden rounded-[19px] border-2 border-dashed border-[#e5dfdb] bg-white sm:h-[218px]"
            role="group"
          >
            {!hasSignature && (
              <p className="pointer-events-none absolute inset-x-4 top-[34%] text-center text-[15px] text-[#918982] sm:text-[17px]">
                Sign here with your finger
              </p>
            )}
            <svg
              aria-hidden="true"
              className="absolute inset-x-6 top-4 bottom-[43px] h-[calc(100%-60px)] w-[calc(100%-48px)] touch-none"
              onPointerCancel={finishSignature}
              onPointerDown={startSignature}
              onPointerMove={drawSignature}
              onPointerUp={finishSignature}
              preserveAspectRatio="none"
              viewBox="0 0 1000 300"
            >
              {signaturePaths.map((path, index) => (
                <path
                  d={path}
                  fill="none"
                  key={`${index}-${path.length}`}
                  stroke="#211b17"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="7"
                />
              ))}
              {activePath && (
                <path
                  d={activePath}
                  fill="none"
                  stroke="#211b17"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="7"
                />
              )}
            </svg>
            <button
              aria-label="Clear signature"
              className="absolute bottom-[48px] left-[22px] flex size-[24px] items-center justify-center rounded-full text-[19px] font-semibold text-[#827a74] transition hover:bg-[#f7f4f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#c95708]"
              disabled={isSubmitting}
              onClick={clearSignature}
              type="button"
            >
              ×
            </button>
            <div
              aria-hidden="true"
              className="absolute inset-x-[22px] bottom-[51px] border-b border-[#e5dfdb]"
            />
          </div>
          <div className="mt-[10px] flex items-center justify-between gap-4 text-[13px] text-[#827a74] sm:text-[14px]">
            <span>{patientName}</span>
            <time dateTime={dateTime}>{displayedDate}</time>
          </div>
          {submitError && (
            <p
              className={`mt-[12px] rounded-[12px] border px-4 py-3 text-[13px] leading-[1.45] ${
                savedPatientId
                  ? "border-[#ead8ad] bg-[#fffaf0] text-[#716a65]"
                  : "border-[#f1c7c1] bg-[#fff7f5] text-[#a12d20]"
              }`}
              role="alert"
            >
              {submitError}
            </p>
          )}
        </section>
      </div>

      <footer className="fixed inset-x-0 bottom-0 z-10 border-t border-[#e5dfdb] bg-white/95 px-6 py-[15px] backdrop-blur sm:px-8 sm:py-[17px]">
        <div className="mx-auto w-full max-w-[900px]">
          <button
            className="h-[62px] w-full rounded-[18px] border border-[#e5dfdb] bg-[#faf8f5] px-5 text-[16px] font-semibold text-[#827a74] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] enabled:border-[#d94b00] enabled:bg-[#d94b00] enabled:text-white enabled:hover:bg-[#c94300] sm:h-[66px] sm:text-[17px]"
            disabled={
              isSubmitting ||
              (!savedPatientId &&
                (!hasSignature ||
                  !draftValid ||
                  !statement ||
                  statementLoading ||
                  Boolean(statementError) ||
                  !identityReady))
            }
            onClick={() => {
              if (savedPatientId) {
                router.replace(`/doctor/patients/${savedPatientId}`);
                return;
              }
              void submitConsent();
            }}
            type="button"
          >
            {savedPatientId
              ? "Continue to patient"
              : isSubmitting
              ? "Saving patient and consent…"
              : hasSignature
                ? "Accept consent"
                : "Sign above to accept"}
          </button>
        </div>
      </footer>
    </main>
  );
}
