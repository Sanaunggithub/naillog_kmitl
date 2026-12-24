"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import { captureCameraFile, useCamera } from "@/lib/use-camera";
import { CameraZoomControls, PhoneCameraInput } from "@/components/CameraControls";
import { usePatientCreation } from "@/features/patients/components/PatientCreationProvider";
import { getNextPatientHn } from "@/features/patients/api/patients";
import NationalityOptions from "@/features/patients/components/NationalityOptions";
import {
  hasPatientDraftErrors,
  validatePatientDraft,
  type PatientDraftErrors,
  type PatientDraftField,
} from "@/features/patients/patient-draft-validation";

const GENDER_OPTIONS = ["Male", "Female", "Other"] as const;

const FIELD_ORDER: PatientDraftField[] = [
  "hospitalNumber",
  "firstName",
  "lastName",
  "nationality",
  "phone",
];

const FIELD_IDS: Record<PatientDraftField, string> = {
  hospitalNumber: "patient-hn",
  firstName: "patient-first-name",
  lastName: "patient-last-name",
  nationality: "patient-nationality",
  phone: "patient-phone",
};

const FIELD_CLASS =
  "h-[62px] w-full rounded-[17px] border border-[#e5dfdb] bg-white px-[17px] text-[16px] text-[#211b17] outline-none transition placeholder:text-[#aaa39d] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15 sm:h-[66px]";

function fieldClass(error?: string) {
  return error
    ? `${FIELD_CLASS} border-[#d92d20] focus:border-[#d92d20] focus:ring-[#d92d20]/15`
    : FIELD_CLASS;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p className="mt-[6px] text-[13px] leading-[1.4] text-[#b42318]" id={id}>
      {message}
    </p>
  );
}

function FieldLabel({
  children,
  htmlFor,
  required = false,
}: {
  children: string;
  htmlFor: string;
  required?: boolean;
}) {
  return (
    <label
      className="mb-[8px] block text-[14px] font-semibold text-[#625b56] sm:text-[16px]"
      htmlFor={htmlFor}
    >
      {children}
      {required && (
        <span aria-hidden="true" className="ml-[4px] text-[#d94b00]">
          *
        </span>
      )}
    </label>
  );
}

export default function AddClinicalPatientPage() {
  const photoInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const { draft, restored, updateDraft } = usePatientCreation();
  const autoFilled = useRef(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [errors, setErrors] = useState<PatientDraftErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [nextHn, setNextHn] = useState<string | null>(null);
  const [showCamera, setShowCamera] = useState(false);
  const [captureError, setCaptureError] = useState("");
  const [capturing, setCapturing] = useState(false);
  const camera = useCamera(showCamera);

  function handlePhotoFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (file) {
      updateDraft({ profilePhoto: file });
      setShowCamera(false);
    }
    event.currentTarget.value = "";
  }

  async function capturePatientPhoto() {
    const video = camera.videoRef.current;
    if (!video || camera.status !== "ready") return;
    setCapturing(true);
    setCaptureError("");
    try {
      const file = await captureCameraFile(video, `naillog-patient-${Date.now()}.jpg`);
      updateDraft({ profilePhoto: file });
      setShowCamera(false);
    } catch (error) {
      setCaptureError(error instanceof Error ? error.message : "Could not capture a photo. Try again or choose one from Gallery.");
    } finally {
      setCapturing(false);
    }
  }

  useEffect(() => {
    let active = true;
    getNextPatientHn()
      .then((hn) => {
        if (active) setNextHn(hn);
      })
      .catch(() => {
        // The server still assigns an HN on save; only the preview is missing.
      });
    return () => {
      active = false;
    };
  }, []);

  // Fill the next HN as the field's real value once, after any draft saved in
  // this tab is restored. An HN the user typed is kept; an earlier automatic
  // value is refreshed because another patient may have taken it meanwhile.
  useEffect(() => {
    if (!nextHn || !restored || autoFilled.current) return;
    autoFilled.current = true;
    const current = draft.hospitalNumber.trim();
    if (!current || current === draft.autoHospitalNumber) {
      updateDraft({ hospitalNumber: nextHn, autoHospitalNumber: nextHn });
    }
  }, [draft.autoHospitalNumber, draft.hospitalNumber, nextHn, restored, updateDraft]);

  const usingAutomaticHn =
    draft.autoHospitalNumber !== "" &&
    draft.hospitalNumber.trim() === draft.autoHospitalNumber;

  // After the first attempt, re-check as the user types so errors clear.
  useEffect(() => {
    if (submitted) setErrors(validatePatientDraft(draft));
  }, [draft, submitted]);

  function fieldProps(field: PatientDraftField) {
    const message = errors[field];
    return {
      "aria-invalid": message ? true : undefined,
      "aria-describedby": message ? `${FIELD_IDS[field]}-error` : undefined,
      className: fieldClass(message),
    };
  }

  useEffect(() => {
    if (!draft.profilePhoto) {
      setPhotoUrl(null);
      return;
    }

    const url = URL.createObjectURL(draft.profilePhoto);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [draft.profilePhoto]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validatePatientDraft(draft);
    setSubmitted(true);
    setErrors(nextErrors);
    if (hasPatientDraftErrors(nextErrors)) {
      const firstInvalid = FIELD_ORDER.find((field) => nextErrors[field]);
      if (firstInvalid) document.getElementById(FIELD_IDS[firstInvalid])?.focus();
      return;
    }
    router.push("/doctor/patients/new/consent");
  }

  return (
    <main className="min-h-screen bg-[#faf8f5] pb-[175px] sm:pb-[185px]">
      <div className="mx-auto w-full max-w-[960px] px-6 pb-8 pt-[26px] sm:px-8 sm:pt-[32px] lg:px-12 lg:pt-[40px]">
        <header className="flex items-center gap-[15px] sm:gap-[17px]">
          <Link
            aria-label="Back to patients"
            className="flex size-[48px] shrink-0 items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[#625b56] transition hover:bg-[#f7f4f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
            href="/doctor/patients"
          >
            <ClinicalIcon className="size-[21px]" name="back" />
          </Link>
          <div>
            <p className="text-[13px] font-medium leading-[1.4] text-[#827a74] sm:text-[14px]">
              Step 1 of 2 <span className="mx-[7px]">·</span>
              <span className="font-semibold text-[#d94b00]">Details</span>
            </p>
            <h1 className="mt-[3px] text-[21px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#211b17] sm:text-[23px]">
              Add patient
            </h1>
          </div>
        </header>

        <form
          className="mt-[24px] space-y-[27px] sm:mt-[28px] sm:space-y-[31px]"
          id="add-clinical-patient-form"
          noValidate
          onSubmit={handleSubmit}
        >
          <section
            aria-label="Patient photo"
            className="flex min-h-[168px] items-center gap-[20px] rounded-[24px] border border-[#e5dfdb] bg-white px-[17px] py-[17px] sm:gap-[24px] sm:px-[21px] sm:py-[20px]"
          >
            <div className="flex size-[104px] shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-[#e5dfdb] bg-[#faf8f5] text-[#827a74] sm:size-[120px]">
              {photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  alt="Selected patient"
                  className="size-full object-cover"
                  src={photoUrl}
                />
              ) : (
                <ClinicalIcon className="size-[32px]" name="person" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-[17px] font-semibold leading-[1.35] text-[#211b17] sm:text-[20px]">
                Patient photo
              </h2>
              <p className="mt-[3px] text-[14px] leading-[1.45] text-[#716a65] sm:text-[16px]">
                Used to confirm identity at each visit
              </p>
              <input
                aria-hidden="true"
                accept="image/*"
                className="hidden"
                onChange={handlePhotoFile}
                ref={photoInputRef}
                tabIndex={-1}
                type="file"
              />
              <button
                className="mt-[12px] inline-flex h-[50px] items-center gap-[11px] rounded-[16px] bg-[#d94b00] px-[17px] text-[15px] font-semibold text-white transition hover:bg-[#c94300] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c75100] sm:h-[56px] sm:px-[20px] sm:text-[16px]"
                onClick={() => { setCaptureError(""); setShowCamera(true); }}
                type="button"
              >
                <ClinicalIcon className="size-[19px]" name="camera" />
                {photoUrl ? "Change photo" : "Capture photo"}
              </button>
            </div>
          </section>

          <section aria-labelledby="identity-heading">
            <h2
              className="mb-[14px] text-[13px] font-bold uppercase tracking-[0.1em] text-[#827a74] sm:mb-[16px]"
              id="identity-heading"
            >
              Identity
            </h2>

            <div>
              <FieldLabel htmlFor="patient-hn">
                Patient ID (HN)
              </FieldLabel>
              <input
                autoComplete="off"
                {...fieldProps("hospitalNumber")}
                aria-describedby={
                  errors.hospitalNumber ? "patient-hn-error" : "patient-hn-hint"
                }
                id="patient-hn"
                maxLength={20}
                name="hospitalNumber"
                onChange={(event) =>
                  updateDraft({ hospitalNumber: event.target.value })
                }
                placeholder="Automatic"
                value={draft.hospitalNumber}
              />
              {errors.hospitalNumber ? (
                <FieldError id="patient-hn-error" message={errors.hospitalNumber} />
              ) : (
                <p className="mt-[6px] text-[12px] leading-[1.45] text-[#827a74]" id="patient-hn-hint">
                  {usingAutomaticHn ? (
                    "Next available HN, filled in automatically. Change it only if the patient already has an HN."
                  ) : draft.hospitalNumber.trim() ? (
                    <>
                      Using the HN you typed.{" "}
                      <button
                        className="font-semibold text-[#d94b00] underline underline-offset-2"
                        onClick={() =>
                          updateDraft({
                            hospitalNumber: nextHn ?? "",
                            autoHospitalNumber: nextHn ?? "",
                          })
                        }
                        type="button"
                      >
                        Use automatic HN
                      </button>
                    </>
                  ) : (
                    "Leave empty to assign the next HN automatically when the patient is saved. Type an HN only if the patient already has one."
                  )}
                </p>
              )}
            </div>

            <div className="mt-[18px] grid grid-cols-2 gap-[13px] sm:mt-[20px] sm:gap-[16px]">
              <div>
                <FieldLabel htmlFor="patient-first-name" required>
                  First name
                </FieldLabel>
                <input
                  autoComplete="given-name"
                  {...fieldProps("firstName")}
                  id="patient-first-name"
                  name="firstName"
                  onChange={(event) =>
                    updateDraft({ firstName: event.target.value })
                  }
                  placeholder="First name"
                  required
                  value={draft.firstName}
                />
                <FieldError id="patient-first-name-error" message={errors.firstName} />
              </div>
              <div>
                <FieldLabel htmlFor="patient-last-name" required>
                  Last name
                </FieldLabel>
                <input
                  autoComplete="family-name"
                  {...fieldProps("lastName")}
                  id="patient-last-name"
                  name="lastName"
                  onChange={(event) =>
                    updateDraft({ lastName: event.target.value })
                  }
                  placeholder="Last name"
                  required
                  value={draft.lastName}
                />
                <FieldError id="patient-last-name-error" message={errors.lastName} />
              </div>
            </div>

            <fieldset className="mt-[19px]">
              <legend className="mb-[8px] text-[14px] font-semibold text-[#625b56] sm:text-[16px]">
                Gender
              </legend>
              <div className="grid h-[62px] grid-cols-3 overflow-hidden rounded-[17px] border border-[#e5dfdb] bg-white sm:h-[66px]">
                {GENDER_OPTIONS.map((option) => {
                  const isSelected = draft.gender === option;

                  return (
                    <button
                      aria-pressed={isSelected}
                      className={`text-[14px] font-semibold transition focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#c95708] sm:text-[16px] ${
                        isSelected
                          ? "bg-[#fff0e8] text-[#c44700]"
                          : "text-[#625b56] hover:bg-[#faf8f5]"
                      }`}
                      key={option}
                      onClick={() =>
                        updateDraft({ gender: isSelected ? "" : option })
                      }
                      type="button"
                    >
                      {option}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div className="mt-[19px] grid grid-cols-2 gap-[13px] sm:mt-[21px] sm:gap-[16px]">
              <div>
                <FieldLabel htmlFor="patient-date-of-birth">
                  Date of birth
                </FieldLabel>
                <input
                  className={FIELD_CLASS}
                  id="patient-date-of-birth"
                  name="dateOfBirth"
                  onChange={(event) =>
                    updateDraft({ dateOfBirth: event.target.value })
                  }
                  type="date"
                  value={draft.dateOfBirth}
                />
              </div>
              <div>
                <FieldLabel htmlFor="patient-nationality">
                  Nationality
                </FieldLabel>
                <input
                  {...fieldProps("nationality")}
                  id="patient-nationality"
                  list="patient-nationality-options"
                  name="nationality"
                  onChange={(event) =>
                    updateDraft({ nationality: event.target.value })
                  }
                  value={draft.nationality}
                />
                <NationalityOptions id="patient-nationality-options" />
                <FieldError id="patient-nationality-error" message={errors.nationality} />
              </div>
            </div>
          </section>

          <section aria-labelledby="contact-heading">
            <h2
              className="mb-[14px] text-[13px] font-bold uppercase tracking-[0.1em] text-[#827a74] sm:mb-[16px]"
              id="contact-heading"
            >
              Contact
            </h2>

            <div>
              <FieldLabel htmlFor="patient-phone">Mobile phone</FieldLabel>
              <div className="flex gap-[10px]">
                <div
                  aria-label="Country calling code"
                  className="flex h-[62px] w-[75px] shrink-0 items-center justify-center rounded-[17px] border border-[#e5dfdb] bg-white text-[15px] text-[#625b56] sm:h-[66px] sm:w-[82px] sm:text-[16px]"
                >
                  +66
                </div>
                <input
                  autoComplete="tel-national"
                  {...fieldProps("phone")}
                  id="patient-phone"
                  name="phone"
                  onChange={(event) =>
                    updateDraft({ phone: event.target.value })
                  }
                  placeholder="8x xxx xxxx"
                  type="tel"
                  value={draft.phone}
                />
              </div>
              <FieldError id="patient-phone-error" message={errors.phone} />
            </div>

            <div className="mt-[18px] sm:mt-[20px]">
              <FieldLabel htmlFor="patient-email">Email address</FieldLabel>
              <input
                autoComplete="email"
                className={FIELD_CLASS}
                id="patient-email"
                name="email"
                onChange={(event) =>
                  updateDraft({ email: event.target.value })
                }
                placeholder="name@example.com"
                type="email"
                value={draft.email}
              />
            </div>
          </section>
        </form>
      </div>

      <footer className="fixed inset-x-0 bottom-0 z-10 border-t border-[#e5dfdb] bg-white/95 px-6 py-[15px] backdrop-blur sm:px-8 sm:py-[17px]">
        <div className="mx-auto flex w-full max-w-[900px] flex-col gap-[10px] md:flex-row md:items-center md:justify-between md:gap-6">
          <p className="order-2 text-center text-[13px] leading-[1.4] text-[#918982] md:order-1 md:text-left md:text-[14px]">
            Next: patient reviews and signs the consent statement
          </p>
          <button
            className="order-1 flex h-[62px] w-full items-center justify-center gap-[12px] rounded-[18px] bg-[#d94b00] px-5 text-[16px] font-semibold text-white shadow-[0_8px_16px_rgba(181,66,0,0.15)] transition hover:bg-[#c94300] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c75100] active:translate-y-px md:order-2 md:max-w-[360px]"
            form="add-clinical-patient-form"
            type="submit"
          >
            Add patient
            <ClinicalIcon className="size-[20px]" name="arrow-right" />
          </button>
        </div>
      </footer>
      {showCamera && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 sm:p-4">
          <section aria-label="Patient photo camera" aria-modal="true" className="flex h-[100dvh] w-full max-w-[620px] flex-col bg-white p-4 sm:h-auto sm:rounded-[20px]" role="dialog">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-lg font-semibold">Patient photo</h2>
              <button className="rounded-lg px-3 py-2 text-sm font-semibold" onClick={() => setShowCamera(false)} type="button">Close</button>
            </div>
            <div className="relative mt-3 min-h-0 flex-1 overflow-hidden rounded-xl bg-[#211b17] sm:aspect-[4/3] sm:flex-none">
              <video
                aria-label="Patient photo live camera preview"
                autoPlay
                className="absolute inset-0 size-full object-contain"
                muted
                onCanPlay={camera.markReady}
                onLoadedMetadata={camera.markReady}
                playsInline
                ref={camera.videoRef}
              />
              {camera.status === "loading" && <p className="absolute inset-0 flex items-center justify-center text-white" role="status">Starting camera preview…</p>}
              {camera.status === "error" && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#211b17]/75 p-4 text-center text-white">
                  <p role="alert">{camera.error}</p>
                  <button className="rounded-lg bg-white px-3 py-2 text-sm font-semibold text-[#211b17]" onClick={camera.retry} type="button">Try camera again</button>
                </div>
              )}
            </div>
            {captureError && <p className="mt-2 text-sm text-[#b42318]" role="alert">{captureError}</p>}
            <div className="-mt-[1px] rounded-b-xl bg-white px-2 pb-2 pt-2">
              {camera.status === "ready" && <CameraZoomControls zoom={camera.zoom} error={camera.zoomError} changing={camera.zoomChanging} onZoom={camera.setZoom} />}
            <div className="mt-2 flex flex-wrap justify-center gap-3">
              <button className="rounded-lg border border-[#e5dfdb] px-4 py-2 text-sm font-semibold" onClick={() => photoInputRef.current?.click()} type="button">Gallery</button>
              <PhoneCameraInput onChange={handlePhotoFile} />
              <button className="rounded-lg bg-[#d94b00] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={camera.status !== "ready" || capturing || camera.zoomChanging} onClick={() => void capturePatientPhoto()} type="button">Take photo</button>
              <button className="rounded-lg border border-[#e5dfdb] px-4 py-2 text-sm font-semibold disabled:opacity-50" disabled={camera.status === "loading"} onClick={camera.switchCamera} type="button">Switch camera</button>
            </div>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
