"use client";

import Link from "next/link";
import { useState, type PointerEvent } from "react";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import { usePatientCreation } from "@/features/patients/components/PatientCreationProvider";

const DEMO_PATIENT = {
  name: "Anong Chaiyaporn",
  hospitalNumber: "HN-205412",
};

const SIGNED_DATE = "6 Oct 2026";

export default function PatientConsentPage() {
  const { draft } = usePatientCreation();
  const [signaturePaths, setSignaturePaths] = useState<string[]>([]);
  const [activePath, setActivePath] = useState("");
  const [isDrawing, setIsDrawing] = useState(false);
  const [submitNotice, setSubmitNotice] = useState(false);

  const patientName =
    `${draft.firstName} ${draft.lastName}`.trim() || DEMO_PATIENT.name;
  const hospitalNumber = draft.hospitalNumber || DEMO_PATIENT.hospitalNumber;
  const initials = patientName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  const hasSignature =
    signaturePaths.length > 0 || activePath.includes(" L ");

  function getPoint(event: PointerEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.round(((event.clientX - bounds.left) / bounds.width) * 1000),
      y: Math.round(((event.clientY - bounds.top) / bounds.height) * 300),
    };
  }

  function startSignature(event: PointerEvent<SVGSVGElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = getPoint(event);
    setActivePath(`M ${point.x} ${point.y}`);
    setIsDrawing(true);
    setSubmitNotice(false);
  }

  function drawSignature(event: PointerEvent<SVGSVGElement>) {
    if (!isDrawing) return;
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
    setSignaturePaths([]);
    setActivePath("");
    setIsDrawing(false);
    setSubmitNotice(false);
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
              {patientName}
            </span>
            <span className="mt-[2px] block text-[13px] leading-[1.35] text-[#827a74] sm:text-[14px]">
              {hospitalNumber} <span className="mx-[4px]">·</span> New patient
            </span>
          </span>
        </section>

        <article className="mt-[18px] rounded-[23px] border border-[#e5dfdb] bg-white px-[18px] py-[19px] sm:mt-[20px] sm:px-[23px] sm:py-[22px]">
          <h2 className="text-[19px] font-semibold leading-[1.35] text-[#211b17] sm:text-[21px]">
            Consent to clinical nail photography
          </h2>
          <p className="mt-[10px] text-[15px] leading-[1.55] text-[#625b56] sm:text-[17px]">
            Your doctor would like to take photographs of your fingernails and
            toenails, including magnified (dermoscope) images, as part of your
            care.
          </p>
          <ol className="mt-[13px] list-decimal space-y-[10px] pl-[22px] text-[15px] leading-[1.55] text-[#625b56] sm:mt-[15px] sm:space-y-[11px] sm:text-[17px]">
            <li className="pl-[3px]">
              Photos are used to record the condition of your nails and to
              compare changes between visits.
            </li>
            <li className="pl-[3px]">
              Images are stored securely with your hospital record and are only
              viewed by the clinical team involved in your care.
            </li>
            <li className="pl-[3px]">
              Photos will not show your face. Your name and hospital number are
              kept separate from any image used outside your care.
            </li>
          </ol>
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
            <time dateTime="2026-10-06">{SIGNED_DATE}</time>
          </div>
          {submitNotice && (
            <p
              className="mt-[12px] rounded-[12px] border border-[#e5dfdb] bg-white px-4 py-3 text-[13px] leading-[1.45] text-[#716a65]"
              role="alert"
            >
              Consent submission is not connected in this preview. No patient
              record or signature has been saved.
            </p>
          )}
        </section>
      </div>

      <footer className="fixed inset-x-0 bottom-0 z-10 border-t border-[#e5dfdb] bg-white/95 px-6 py-[15px] backdrop-blur sm:px-8 sm:py-[17px]">
        <div className="mx-auto w-full max-w-[900px]">
          <button
            className="h-[62px] w-full rounded-[18px] border border-[#e5dfdb] bg-[#faf8f5] px-5 text-[16px] font-semibold text-[#827a74] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] enabled:border-[#d94b00] enabled:bg-[#d94b00] enabled:text-white enabled:hover:bg-[#c94300] sm:h-[66px] sm:text-[17px]"
            disabled={!hasSignature}
            onClick={() => setSubmitNotice(true)}
            type="button"
          >
            {hasSignature ? "Accept consent" : "Sign above to accept"}
          </button>
        </div>
      </footer>
    </main>
  );
}
