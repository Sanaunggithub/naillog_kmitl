"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import {
  getPatient,
  uploadPatientPhoto,
  updatePatient,
  type PatientDetail,
  type PatientUpdateInput,
} from "@/features/patients/api/patients";
import {
  CLINICAL_PATIENT_TAG_PRESENTATION,
  CLINICAL_PATIENT_TAG_FILTERS,
  type ClinicalPatient,
  type ClinicalPatientTagId,
} from "@/features/patients/data/clinical-patients";
import { PATIENT_TAG_PRESENTATION } from "@/features/patients/data/patient-tag-presentation";
import type { PatientListTag } from "@/features/patients/api/patients";
import type { ClinicalPatientProfile } from "@/features/patients/data/clinical-patient-profiles";
import { ApiClientError } from "@/lib/api-client";

type ProfileFieldKey =
  | keyof Omit<ClinicalPatientProfile, "ageLabel" | "diagnosis">
  | "hospitalNumber"
  | "firstName"
  | "lastName";

const PROFILE_FIELDS: { key: ProfileFieldKey; label: string }[] = [
  { key: "hospitalNumber", label: "Patient ID (HN)" },
  { key: "firstName", label: "First name" },
  { key: "lastName", label: "Last name" },
  { key: "gender", label: "Gender" },
  { key: "dateOfBirth", label: "Date of birth" },
  { key: "nationality", label: "Nationality" },
  { key: "mobilePhone", label: "Mobile phone" },
  { key: "emailAddress", label: "Email address" },
];

function getFieldValue(
  key: (typeof PROFILE_FIELDS)[number]["key"],
  profile: ClinicalPatientProfile,
  patientRecord: PatientDetail,
) {
  if (key === "hospitalNumber") return patientRecord.patientHn;
  if (key === "firstName") return patientRecord.firstName;
  if (key === "lastName") return patientRecord.lastName;
  return profile[key];
}

function getEditValue(
  key: (typeof PROFILE_FIELDS)[number]["key"],
  patientRecord: PatientDetail,
) {
  switch (key) {
    case "hospitalNumber":
      return patientRecord.patientHn;
    case "firstName":
      return patientRecord.firstName;
    case "lastName":
      return patientRecord.lastName;
    case "gender":
      return patientRecord.gender ?? "";
    case "dateOfBirth":
      return patientRecord.dateOfBirth?.slice(0, 10) ?? "";
    case "nationality":
      return patientRecord.nationality ?? "";
    case "mobilePhone":
      return patientRecord.mobilePhone ?? "";
    case "emailAddress":
      return patientRecord.email ?? "";
  }
}

function getUpdateFields(
  key: (typeof PROFILE_FIELDS)[number]["key"],
  value: string,
): Omit<PatientUpdateInput, "expectedUpdatedAt"> {
  switch (key) {
    case "hospitalNumber":
      return { patientHn: value };
    case "firstName":
      return { firstName: value };
    case "lastName":
      return { lastName: value };
    case "gender":
      if (!value) return { gender: null };
      if (value === "male" || value === "female" || value === "other") {
        return { gender: value };
      }
      throw new Error("Choose a valid gender.");
    case "dateOfBirth":
      return { dateOfBirth: value || null };
    case "nationality":
      return { nationality: value || null };
    case "mobilePhone":
      return { mobilePhone: value || null };
    case "emailAddress":
      return { email: value || null };
  }
}

function formatProfileDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Bangkok",
  }).format(date);
}

function ProfileEditDialog({
  fieldKey,
  label,
  value,
  onCancel,
  onSave,
  saving,
  error,
}: {
  fieldKey: ProfileFieldKey;
  label: string;
  value: string;
  onCancel: () => void;
  onSave: (nextValue: string) => void;
  saving: boolean;
  error: string;
}) {
  const [nextValue, setNextValue] = useState(value);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSave(nextValue.trim());
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#211b17]/45 sm:items-center sm:px-5 sm:py-8"
      onKeyDown={(event) => {
        if (event.key === "Escape") onCancel();
      }}
    >
      <form
        aria-labelledby="edit-patient-field-title"
        aria-modal="true"
        className="w-full max-w-[480px] rounded-t-[24px] bg-white px-5 pb-6 pt-5 shadow-2xl sm:rounded-[24px] sm:px-6 sm:py-6"
        onSubmit={submit}
        role="dialog"
      >
        <h2
          className="text-[18px] font-semibold text-[#211b17]"
          id="edit-patient-field-title"
        >
          Edit {label.toLowerCase()}
        </h2>
        <label className="mt-5 block text-[13px] font-medium text-[#716a65]">
          {label}
          {fieldKey === "gender" ? (
            <select
              autoFocus
              className="mt-2 h-[48px] w-full rounded-[12px] border border-[#e5dfdb] bg-white px-3 text-[15px] text-[#211b17] outline-none focus:border-[#d94b00] focus:ring-2 focus:ring-[#d94b00]/15"
              onChange={(event) => setNextValue(event.target.value)}
              value={nextValue}
            >
              <option value="">Not specified</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </select>
          ) : (
            <input
              autoFocus
              className="mt-2 h-[48px] w-full rounded-[12px] border border-[#e5dfdb] px-3 text-[15px] text-[#211b17] outline-none focus:border-[#d94b00] focus:ring-2 focus:ring-[#d94b00]/15"
              onChange={(event) => setNextValue(event.target.value)}
              type={
                fieldKey === "dateOfBirth"
                  ? "date"
                  : fieldKey === "emailAddress"
                    ? "email"
                    : fieldKey === "mobilePhone"
                      ? "tel"
                      : "text"
              }
              value={nextValue}
            />
          )}
        </label>
        {error ? (
          <p className="mt-3 text-[13px] text-[#b42318]" role="alert">
            {error}
          </p>
        ) : null}
        <div className="mt-5 flex justify-end gap-3">
          <button
            className="h-[44px] rounded-[12px] border border-[#e5dfdb] px-4 text-[14px] font-semibold text-[#625b56]"
            onClick={onCancel}
            disabled={saving}
            type="button"
          >
            Cancel
          </button>
          <button
            className="h-[44px] rounded-[12px] bg-[#d94b00] px-5 text-[14px] font-semibold text-white"
            disabled={saving}
            type="submit"
          >
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
        <p className="mt-4 text-[12px] text-[#827a74]">
          Changes are saved to the patient record.
        </p>
      </form>
    </div>
  );
}

export default function PatientProfilePage({
  patient,
  patientRecord: initialPatientRecord,
  profile: initialProfile,
  stats,
  patientTags,
}: {
  patient: ClinicalPatient;
  patientRecord: PatientDetail;
  profile: ClinicalPatientProfile;
  stats: { logCount: number; photoCount: number; lastVisit: string };
  patientTags?: PatientListTag[];
}) {
  const router = useRouter();
  const [patientRecord, setPatientRecord] = useState(initialPatientRecord);
  const [tags, setTags] = useState<ClinicalPatientTagId[]>(patient.tags);
  const [editTarget, setEditTarget] = useState<
    (typeof PROFILE_FIELDS)[number]["key"] | null
  >(null);
  const [showTagPicker, setShowTagPicker] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState("");
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [savingField, setSavingField] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const profileSectionRef = useRef<HTMLElement>(null);

  const name = [patientRecord.firstName, patientRecord.lastName]
    .filter(Boolean)
    .join(" ");
  const hospitalNumber = patientRecord.patientHn;
  const profile: ClinicalPatientProfile = {
    ...initialProfile,
    gender: patientRecord.gender ?? "—",
    dateOfBirth: formatProfileDate(patientRecord.dateOfBirth),
    nationality: patientRecord.nationality ?? "—",
    mobilePhone: patientRecord.mobilePhone ?? "—",
    emailAddress: patientRecord.email ?? "—",
  };

  useEffect(() => {
    if (!avatarUrl) return;
    return () => URL.revokeObjectURL(avatarUrl);
  }, [avatarUrl]);

  const missingTags = CLINICAL_PATIENT_TAG_FILTERS.filter(
    (tag): tag is { id: ClinicalPatientTagId; label: string } =>
      tag.id !== "all" && !tags.includes(tag.id),
  );
  const editValue = editTarget
    ? getEditValue(editTarget, patientRecord)
    : "";

  async function saveField(value: string) {
    if (!editTarget || savingField) return;
    setSavingField(true);
    setSaveError("");

    try {
      const updated = await updatePatient(patientRecord.id, {
        expectedUpdatedAt: patientRecord.updatedAt,
        ...getUpdateFields(editTarget, value),
      });
      setPatientRecord((current) => ({ ...current, ...updated }));
      setStatusMessage("Patient information saved.");
      setEditTarget(null);
    } catch (error: unknown) {
      if (error instanceof ApiClientError && error.status === 401) {
        router.replace("/login");
        return;
      }

      let message =
        error instanceof Error
          ? error.message
          : "Could not save patient information. Try again.";
      if (error instanceof ApiClientError && error.status === 409) {
        try {
          setPatientRecord(await getPatient(patientRecord.id));
        } catch (refreshError: unknown) {
          if (
            refreshError instanceof ApiClientError &&
            refreshError.status === 401
          ) {
            router.replace("/login");
            return;
          }
          message +=
            " The latest patient details could not be reloaded; refresh the page before trying again.";
        }
      }
      setSaveError(message);
    } finally {
      setSavingField(false);
    }
  }

  async function selectAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || avatarUploading) return;

    setAvatarUrl(URL.createObjectURL(file));
    setAvatarError("");
    setAvatarUploading(true);
    try {
      const uploaded = await uploadPatientPhoto(patientRecord.id, file);
      setPatientRecord((current) => ({
        ...current,
        photoUrl: uploaded.thumbnailUrl,
      }));
      setAvatarUrl(null);
      setStatusMessage("Patient photo saved.");
    } catch (error: unknown) {
      setAvatarUrl(null);
      if (error instanceof ApiClientError && error.status === 401) {
        router.replace("/login");
        return;
      }
      setAvatarError(
        error instanceof Error
          ? error.message
          : "Could not save the patient photo. Try again.",
      );
    } finally {
      setAvatarUploading(false);
    }
  }

  function selectTag(tagId: ClinicalPatientTagId) {
    setTags((current) => [...current, tagId]);
    setShowTagPicker(false);
  }

  function openEditField(key: ProfileFieldKey) {
    setSaveError("");
    setEditTarget(key);
  }

  function goToProfileInfo() {
    setShowMoreMenu(false);
    profileSectionRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <main className="min-h-screen bg-[#faf8f5] pb-10">
      <div className="mx-auto w-full max-w-[1080px] px-4 pb-8 pt-[18px] sm:px-8 sm:pt-[28px] lg:px-12 lg:pt-[36px]">
        <header className="relative flex h-[48px] items-center justify-between">
          <Link
            aria-label="Back to patients"
            className="flex size-[42px] shrink-0 items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[#625b56] transition hover:bg-[#f4f0ed] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
            href="/doctor/patients"
          >
            <ClinicalIcon className="size-[20px]" name="back" />
          </Link>
          <h1 className="absolute left-1/2 -translate-x-1/2 text-[18px] font-semibold text-[#625b56] sm:text-[20px]">
            Patient
          </h1>
          <div className="relative">
            <button
              aria-expanded={showMoreMenu}
              aria-haspopup="menu"
              aria-label="More patient actions"
              className="flex size-[42px] items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[22px] font-semibold leading-none text-[#625b56] hover:bg-[#f4f0ed]"
              onClick={() => setShowMoreMenu((current) => !current)}
              type="button"
            >
              ···
            </button>
            {showMoreMenu && (
              <div
                className="absolute right-0 top-[48px] z-20 w-[190px] rounded-[14px] border border-[#e5dfdb] bg-white p-1.5 shadow-lg"
                role="menu"
              >
                <button
                  className="w-full rounded-[9px] px-3 py-2.5 text-left text-[13px] font-medium text-[#211b17] hover:bg-[#faf8f5]"
                  onClick={goToProfileInfo}
                  role="menuitem"
                  type="button"
                >
                  Edit patient information
                </button>
                <Link
                  className="block rounded-[9px] px-3 py-2.5 text-[13px] font-medium text-[#211b17] hover:bg-[#faf8f5]"
                  href={`/doctor/patients/${patient.id}/logs`}
                  role="menuitem"
                >
                  View photo logs
                </Link>
              </div>
            )}
          </div>
        </header>

        <section
          aria-label="Patient summary"
          className="mt-[22px] flex items-center gap-[15px] sm:mt-[28px] sm:gap-[20px]"
        >
          <div className="relative size-[88px] shrink-0 sm:size-[106px]">
            {avatarUrl || patientRecord.photoUrl ? (
              <img
                alt={`${name} profile`}
                className="size-full rounded-full object-cover"
                src={avatarUrl ?? patientRecord.photoUrl ?? ""}
              />
            ) : (
              <svg
                aria-hidden="true"
                className="size-full rounded-full bg-[#f0d7c3]"
                viewBox="0 0 100 100"
              >
                <circle cx="50" cy="38" fill="#c69a7b" r="18" />
                <path
                  d="M12 94c3-22 18-34 38-34s35 12 38 34"
                  fill="#c69a7b"
                />
              </svg>
            )}
            <input
              accept="image/*"
              className="sr-only"
              disabled={avatarUploading}
              onChange={selectAvatar}
              ref={avatarInputRef}
              type="file"
            />
            <button
              aria-label={
                avatarUploading ? "Saving patient photo" : "Change patient photo"
              }
              className="absolute bottom-0 right-[-3px] flex size-[36px] items-center justify-center rounded-full border-2 border-[#faf8f5] bg-white text-[#716a65] shadow-sm hover:bg-[#f4f0ed] disabled:cursor-not-allowed disabled:opacity-60"
              disabled={avatarUploading}
              onClick={() => avatarInputRef.current?.click()}
              type="button"
            >
              <ClinicalIcon className="size-[17px]" name="camera" />
            </button>
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-[20px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#211b17] sm:text-[27px]">
              {name}
            </h2>
            <p className="mt-[5px] text-[13px] text-[#827a74] sm:text-[15px]">
              {hospitalNumber} <span className="mx-1">·</span> {profile.gender}
              {profile.ageLabel ? `, ${profile.ageLabel}` : ""}
            </p>
            <div className="mt-[8px] inline-flex max-w-full items-center gap-[7px] rounded-full border border-[#e5dfdb] bg-white px-[10px] py-[5px]">
              <span className="rounded-full bg-[#faf8f5] px-[7px] py-[2px] text-[11px] font-semibold text-[#827a74]">
                Dx
              </span>
              <span className="truncate text-[12px] font-semibold text-[#3d3732] sm:text-[13px]">
                {profile.diagnosis}
              </span>
            </div>
          </div>
        </section>
        {avatarError ? (
          <p className="mt-2 text-[12px] text-[#b42318]" role="alert">
            {avatarError}
          </p>
        ) : null}

        <section
          aria-label="Personal tags"
          className="relative mt-[18px] rounded-[18px] border border-[#e5dfdb] bg-white px-[14px] py-[13px] sm:mt-[22px] sm:px-[18px] sm:py-[15px]"
        >
          <h2 className="flex items-center gap-[7px] text-[12px] font-medium text-[#827a74] sm:text-[13px]">
            <svg
              aria-hidden="true"
              className="size-[14px]"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              viewBox="0 0 24 24"
            >
              <rect height="10" rx="2" width="14" x="5" y="11" />
              <path d="M8 11V8a4 4 0 0 1 8 0v3" />
            </svg>
            My tags · only you see these
          </h2>
          <ul className="mt-[8px] flex flex-wrap items-center gap-[7px]">
            {patientTags
              ? patientTags.map((tag) => {
                  const presentation = PATIENT_TAG_PRESENTATION[tag.color];
                  return (
                    <li key={tag.id}>
                      <span
                        className={`inline-flex items-center gap-[6px] rounded-full px-[10px] py-[6px] text-[12px] font-semibold ${presentation.badge}`}
                      >
                        <span
                          className={`size-[9px] rounded-full ${presentation.dot}`}
                        />
                        {tag.name}
                      </span>
                    </li>
                  );
                })
              : tags.map((tagId) => {
                  const tag = CLINICAL_PATIENT_TAG_PRESENTATION[tagId];
                  return (
                    <li key={tagId}>
                      <span
                        className={`inline-flex items-center gap-[6px] rounded-full px-[10px] py-[6px] text-[12px] font-semibold ${tag.badge}`}
                      >
                        <span className={`size-[9px] rounded-full ${tag.dot}`} />
                        {tag.label}
                      </span>
                    </li>
                  );
                })}
            {!patientTags && (
              <li>
                <button
                  aria-expanded={showTagPicker}
                  className="inline-flex h-[31px] items-center gap-[5px] rounded-full border border-dashed border-[#d9d3cf] px-[10px] text-[12px] font-semibold text-[#625b56] hover:border-[#c95708] hover:text-[#c95708]"
                  onClick={() => setShowTagPicker((current) => !current)}
                  type="button"
                >
                  <ClinicalIcon className="size-[14px]" name="plus" />
                  Tag
                </button>
              </li>
            )}
          </ul>
          {showTagPicker && !patientTags && (
            <div className="absolute left-[12px] top-full z-20 mt-2 w-[220px] rounded-[14px] border border-[#e5dfdb] bg-white p-2 shadow-lg">
              {missingTags.length ? (
                missingTags.map((tag) => (
                  <button
                    className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[13px] text-[#211b17] hover:bg-[#faf8f5]"
                    key={tag.id}
                    onClick={() => selectTag(tag.id)}
                    type="button"
                  >
                    <span
                      className={`size-[9px] rounded-full ${CLINICAL_PATIENT_TAG_PRESENTATION[tag.id].dot}`}
                    />
                    {tag.label}
                  </button>
                ))
              ) : (
                <p className="px-2.5 py-2 text-[12px] text-[#827a74]">
                  All available tags are added.
                </p>
              )}
            </div>
          )}
        </section>

        <section
          aria-label="Patient photo statistics"
          className="mt-[14px] grid grid-cols-3 gap-[8px] sm:mt-[17px] sm:gap-[12px]"
        >
          {[
            { value: String(stats.logCount), label: "Logs" },
            { value: String(stats.photoCount), label: "Photos" },
            { value: stats.lastVisit, label: "Last visit" },
          ].map((stat) => (
            <div
              className="flex min-h-[68px] flex-col items-center justify-center rounded-[16px] border border-[#e5dfdb] bg-white px-2 py-[9px] sm:min-h-[82px] sm:rounded-[18px]"
              key={stat.label}
            >
              <p className="text-[17px] font-semibold leading-[1.2] text-[#211b17] sm:text-[20px]">
                {stat.value}
              </p>
              <p className="mt-[3px] text-[11px] text-[#827a74] sm:text-[13px]">
                {stat.label}
              </p>
            </div>
          ))}
        </section>

        <div className="mt-[14px] grid grid-cols-2 gap-[10px] sm:mt-[17px] sm:gap-[13px]">
          {patient.consentStatus === "valid" ? (
            <Link
              className="inline-flex min-h-[54px] items-center justify-center gap-[8px] rounded-[16px] bg-[#d94b00] px-3 text-center text-[13px] font-semibold text-white shadow-[0_8px_16px_rgba(181,66,0,0.15)] transition hover:bg-[#c94300] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:min-h-[60px] sm:rounded-[18px] sm:text-[15px]"
              href={`/doctor/photo-logs/new?patientId=${patient.id}`}
            >
              <ClinicalIcon className="size-[18px]" name="camera" />
              Log new photos
            </Link>
          ) : (
            <div>
              <button
                aria-describedby="photo-consent-required"
                className="inline-flex min-h-[54px] w-full cursor-not-allowed items-center justify-center gap-[8px] rounded-[16px] bg-[#d94b00] px-3 text-center text-[13px] font-semibold text-white opacity-50 shadow-[0_8px_16px_rgba(181,66,0,0.15)] sm:min-h-[60px] sm:rounded-[18px] sm:text-[15px]"
                disabled
                title="Valid consent is required to log new photos."
                type="button"
              >
                <ClinicalIcon className="size-[18px]" name="camera" />
                Log new photos
              </button>
              <p
                className="mt-2 text-center text-[12px] text-[#827a74]"
                id="photo-consent-required"
              >
                Valid consent is required before capturing new photos.
              </p>
            </div>
          )}
          <Link
            className="inline-flex min-h-[54px] items-center justify-center gap-[8px] rounded-[16px] bg-[#211b17] px-3 text-center text-[13px] font-semibold text-white transition hover:bg-[#39312b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:min-h-[60px] sm:rounded-[18px] sm:text-[15px]"
            href={`/doctor/patients/${patient.id}/logs`}
          >
            <ClinicalIcon className="size-[18px]" name="calendar" />
            View logs
          </Link>
        </div>

        <section
          aria-labelledby="patient-information-heading"
          className="mt-[23px] sm:mt-[29px]"
          ref={profileSectionRef}
        >
          <div className="mb-[9px] flex items-center justify-between gap-3">
            <h2
              className="text-[12px] font-bold tracking-[0.1em] text-[#827a74] sm:text-[13px]"
              id="patient-information-heading"
            >
              Patient information
            </h2>
            <p className="text-[11px] text-[#918982] sm:text-[13px]">
              Tap a pencil to edit
            </p>
          </div>
          <div className="overflow-hidden rounded-[18px] border border-[#e5dfdb] bg-white px-[14px] sm:px-[18px]">
            <dl className="grid grid-cols-1 sm:grid-cols-2 sm:gap-x-8">
              {PROFILE_FIELDS.map((field) => (
                <div
                  className="flex min-h-[64px] items-center justify-between gap-3 border-b border-[#eee9e5] py-[10px] sm:min-h-[74px]"
                  key={field.key}
                >
                  <div className="min-w-0">
                    <dt className="text-[11px] font-semibold text-[#918982] sm:text-[12px]">
                      {field.label}
                    </dt>
                    <dd className="mt-[3px] truncate text-[14px] font-medium text-[#211b17] sm:text-[15px]">
                      {getFieldValue(field.key, profile, patientRecord) || "—"}
                    </dd>
                  </div>
                  <button
                    aria-label={`Edit ${field.label}`}
                    className="flex size-[32px] shrink-0 items-center justify-center rounded-full text-[#827a74] transition hover:bg-[#faf8f5] hover:text-[#d94b00] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#c95708]"
                    onClick={() => openEditField(field.key)}
                    type="button"
                  >
                    <ClinicalIcon className="size-[16px]" name="edit" />
                  </button>
                </div>
              ))}
            </dl>
          </div>
        </section>
        <p aria-live="polite" className="sr-only">
          {statusMessage}
        </p>
      </div>

      {editTarget && (
        <ProfileEditDialog
          error={saveError}
          fieldKey={editTarget}
          label={
            PROFILE_FIELDS.find((field) => field.key === editTarget)?.label ??
            "Patient information"
          }
          onCancel={() => {
            setSaveError("");
            setEditTarget(null);
          }}
          onSave={saveField}
          value={editValue}
          saving={savingField}
        />
      )}
    </main>
  );
}
