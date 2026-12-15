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
  editPatientDiagnosis,
  getDiagnosisSuggestions,
  getPatientDiagnosisHistory,
  getPatientDiagnosisVersions,
  getPatient,
  setPatientDiagnosis,
  uploadPatientPhoto,
  updatePatient,
  type PatientDetail,
  type PatientDiagnosisCurrent,
  type PatientDiagnosisHistoryItem,
  type PatientDiagnosisVersion,
  type PatientUpdateInput,
} from "@/features/patients/api/patients";
import type { ClinicalPatient } from "@/features/patients/data/clinical-patients";
import type { PatientListTag } from "@/features/patients/api/patients";
import type { ClinicalPatientProfile } from "@/features/patients/data/clinical-patient-profiles";
import {
  getClinicalDisplayName,
} from "@/features/clinical-home/hooks/useClinicalIdentity";
import type { AuthMeUser } from "@/features/auth/api/get-me";
import { ApiClientError } from "@/lib/api-client";
import PatientTagsSection from "@/features/patients/components/PatientTagsSection";
import { PATIENT_LIST_URL_KEY } from "@/features/patients/data/patient-list-url";
import NationalityOptions from "@/features/patients/components/NationalityOptions";
import { nationalityLabel } from "@/features/patients/data/nationalities";
import {
  hospitalNumberError,
  NATIONALITY_ERROR,
  NATIONALITY_HINT,
  nameError,
  phoneError,
  toNationalityCode,
} from "@/features/patients/patient-draft-validation";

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
      return patientRecord.nationality ? nationalityLabel(patientRecord.nationality) : "";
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
  // Same rules as the API (UpdatePatientDto), so the user sees a clear message instead of a regex.
  const invalid = (message: string | undefined) => {
    if (message) throw new Error(message);
  };
  switch (key) {
    case "hospitalNumber":
      invalid(hospitalNumberError(value));
      return { patientHn: value };
    case "firstName":
      invalid(nameError(value, "first name"));
      return { firstName: value };
    case "lastName":
      invalid(nameError(value, "last name"));
      return { lastName: value };
    case "gender":
      if (!value) return { gender: null };
      if (value === "male" || value === "female" || value === "other") {
        return { gender: value };
      }
      throw new Error("Choose a valid gender.");
    case "dateOfBirth":
      return { dateOfBirth: value || null };
    case "nationality": {
      const nationality = toNationalityCode(value);
      if (nationality === undefined) throw new Error(NATIONALITY_ERROR);
      return { nationality };
    }
    case "mobilePhone":
      invalid(phoneError(value));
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

function formatDiagnosisDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Bangkok",
  }).format(date);
}

function formatDiagnosisAuthor(name: string, title: string | null) {
  return [title?.trim(), name.trim()].filter(Boolean).join(" ") || "Unknown user";
}

function getDiagnosisLabelError(value: string) {
  const label = value.trim();
  if (!label) return "Enter a diagnosis.";
  if (label.length > 100) return "Diagnosis must be 100 characters or fewer.";
  return "";
}

function getStaleDiagnosisCurrent(
  body: unknown,
): PatientDiagnosisCurrent | null {
  if (!body || typeof body !== "object" || !("current" in body)) return null;
  const current = body.current;
  if (
    !current ||
    typeof current !== "object" ||
    !("id" in current) ||
    !("label" in current) ||
    !("version" in current) ||
    typeof current.id !== "string" ||
    typeof current.label !== "string" ||
    typeof current.version !== "number" ||
    !Number.isInteger(current.version) ||
    current.version < 1
  ) {
    return null;
  }
  return {
    id: current.id,
    label: current.label,
    version: current.version,
  };
}

function DiagnosisAddSheet({
  currentUser,
  hospitalName,
  recordedAt,
  suggestions,
  value,
  saving,
  error,
  onChange,
  onSelectSuggestion,
  onCancel,
  onSubmit,
}: {
  currentUser: AuthMeUser | null;
  hospitalName: string | null;
  recordedAt: string;
  suggestions: string[];
  value: string;
  saving: boolean;
  error: string;
  onChange: (value: string) => void;
  onSelectSuggestion: (value: string) => void;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const currentUserName = currentUser
    ? getClinicalDisplayName(currentUser)
    : "Current user unavailable";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#211b17]/45 sm:items-center sm:px-5 sm:py-8"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !saving) onCancel();
      }}
    >
      <form
        aria-labelledby="add-diagnosis-title"
        aria-modal="true"
        className="w-full max-w-[480px] rounded-t-[24px] bg-white px-5 pb-6 pt-3 shadow-2xl sm:rounded-[24px] sm:px-6 sm:py-6"
        onSubmit={onSubmit}
        role="dialog"
      >
        <div
          aria-hidden="true"
          className="mx-auto mb-4 h-[4px] w-[40px] rounded-full bg-[#e5dfdb] sm:hidden"
        />
        <h2
          className="text-[18px] font-semibold text-[#211b17]"
          id="add-diagnosis-title"
        >
          New diagnosis record
        </h2>
        <p className="mt-2 text-[12px] leading-[1.5] text-[#716a65]">
          Added to this patient&apos;s diagnosis history. Earlier records are
          kept. Everyone caring for this patient at{" "}
          {hospitalName || "this hospital"} can see it.
        </p>
        <div className="mt-4 rounded-[12px] border border-[#e5dfdb] bg-[#faf8f5] px-3 py-[11px] text-[12px] text-[#716a65]">
          <span className="font-semibold text-[#625b56]">
            Will be recorded as
          </span>{" "}
          {currentUserName} · {formatDiagnosisDateTime(recordedAt)}
        </div>
        <label
          className="mt-4 block text-[13px] font-medium text-[#716a65]"
          htmlFor="diagnosis-label"
        >
          Diagnosis
        </label>
        <textarea
          autoFocus
          className="mt-2 min-h-[92px] w-full resize-y rounded-[12px] border border-[#e5dfdb] px-3 py-3 text-[14px] leading-[1.5] text-[#211b17] outline-none focus:border-[#d94b00] focus:ring-2 focus:ring-[#d94b00]/15"
          id="diagnosis-label"
          maxLength={100}
          onChange={(event) => onChange(event.target.value)}
          required
          value={value}
        />
        <p className="mt-1 text-right text-[11px] text-[#918982]">
          {value.length}/100
        </p>
        {suggestions.length > 0 ? (
          <div className="mt-4">
            <p className="text-[12px] font-semibold text-[#716a65]">
              Common at this hospital
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {suggestions.map((suggestion) => (
                <button
                  className="rounded-full border border-[#e5dfdb] bg-[#faf8f5] px-3 py-[7px] text-[12px] font-medium text-[#625b56] transition hover:border-[#d94b00] hover:text-[#d94b00]"
                  key={suggestion}
                  onClick={() => onSelectSuggestion(suggestion)}
                  type="button"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {error ? (
          <p className="mt-2 text-[13px] text-[#b42318]" role="alert">
            {error}
          </p>
        ) : null}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            className="h-[44px] rounded-[12px] border border-[#e5dfdb] bg-[#faf8f5] px-4 text-[14px] font-semibold text-[#625b56] disabled:opacity-60"
            disabled={saving}
            onClick={onCancel}
            type="button"
          >
            Cancel
          </button>
          <button
            className="h-[44px] rounded-[12px] bg-[#d94b00] px-5 text-[14px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            disabled={saving || !currentUser || !value.trim()}
            type="submit"
          >
            {saving ? "Adding..." : "Add record"}
          </button>
        </div>
      </form>
    </div>
  );
}

function DiagnosisEditSheet({
  patientId,
  record,
  value,
  saving,
  error,
  conflictCurrent,
  onChange,
  onUseLatest,
  onKeepMine,
  onCancel,
  onSubmit,
}: {
  patientId: string;
  record: PatientDiagnosisHistoryItem;
  value: string;
  saving: boolean;
  error: string;
  conflictCurrent: PatientDiagnosisCurrent | null;
  onChange: (value: string) => void;
  onUseLatest: () => void;
  onKeepMine: () => void;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [versions, setVersions] = useState<PatientDiagnosisVersion[] | null>(
    null,
  );
  const [versionsError, setVersionsError] = useState(false);
  const [versionsRetry, setVersionsRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setVersions(null);
    setVersionsError(false);
    getPatientDiagnosisVersions(patientId, record.id)
      .then((result) => {
        if (active) setVersions(result);
      })
      .catch(() => {
        if (active) setVersionsError(true);
      });
    return () => {
      active = false;
    };
  }, [patientId, record.id, record.version, versionsRetry]);

  const earlierVersions =
    versions?.filter((version) => version.version < record.version)
      .sort((left, right) => right.version - left.version) ?? [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#211b17]/45 sm:items-center sm:px-5 sm:py-8"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !saving) onCancel();
      }}
    >
      <form
        aria-labelledby="edit-diagnosis-title"
        aria-modal="true"
        className="max-h-[90vh] w-full max-w-[480px] overflow-y-auto rounded-t-[24px] bg-white px-5 pb-6 pt-3 shadow-2xl sm:rounded-[24px] sm:px-6 sm:py-6"
        onSubmit={onSubmit}
        role="dialog"
      >
        <div
          aria-hidden="true"
          className="mx-auto mb-4 h-[4px] w-[40px] rounded-full bg-[#e5dfdb] sm:hidden"
        />
        <h2
          className="text-[18px] font-semibold text-[#211b17]"
          id="edit-diagnosis-title"
        >
          Edit diagnosis record
        </h2>
        <p className="mt-2 text-[12px] leading-[1.5] text-[#716a65]">
          Your change is saved as a new version. The original text, author and
          time stay in this record&apos;s history.
        </p>
        <div className="mt-4 rounded-[12px] border border-[#e5dfdb] bg-[#faf8f5] px-3 py-[11px] text-[12px] text-[#716a65]">
          <span className="font-semibold text-[#625b56]">Recorded by</span>{" "}
          {formatDiagnosisAuthor(record.createdBy.name, record.createdBy.title)}{" "}
          · {formatDiagnosisDateTime(record.createdAt)}
        </div>
        <label
          className="mt-4 block text-[13px] font-medium text-[#716a65]"
          htmlFor="edit-diagnosis-label"
        >
          Diagnosis
        </label>
        <textarea
          autoFocus
          className="mt-2 min-h-[92px] w-full resize-y rounded-[12px] border border-[#e5dfdb] px-3 py-3 text-[14px] leading-[1.5] text-[#211b17] outline-none focus:border-[#d94b00] focus:ring-2 focus:ring-[#d94b00]/15"
          id="edit-diagnosis-label"
          maxLength={100}
          onChange={(event) => onChange(event.target.value)}
          value={value}
        />
        <p className="mt-1 text-right text-[11px] text-[#918982]">
          {value.length}/100
        </p>
        {conflictCurrent ? (
          <div className="mt-3 rounded-[12px] border border-[#f1c7b5] bg-[#fff8f4] p-3">
            <p className="text-[13px] font-semibold text-[#9f3300]" role="alert">
              This record changed since you opened it.
            </p>
            <p className="mt-1 break-words text-[13px] text-[#625b56]">
              Latest text: {conflictCurrent.label}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                className="rounded-full border border-[#e5dfdb] bg-white px-3 py-2 text-[12px] font-semibold text-[#625b56] disabled:opacity-60"
                disabled={saving}
                onClick={onUseLatest}
                type="button"
              >
                Use latest text
              </button>
              <button
                className="rounded-full bg-[#d94b00] px-3 py-2 text-[12px] font-semibold text-white disabled:opacity-60"
                disabled={saving}
                onClick={onKeepMine}
                type="button"
              >
                Keep mine and save again
              </button>
            </div>
          </div>
        ) : null}
        {error ? (
          <p className="mt-2 text-[13px] text-[#b42318]" role="alert">
            {error}
          </p>
        ) : null}
        {versionsError ? (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#e5dfdb] bg-[#faf8f5] p-3">
            <p className="text-[12px] text-[#827a74]">
              Could not load earlier versions.
            </p>
            <button
              className="text-[13px] font-semibold text-[#d94b00] underline underline-offset-2"
              onClick={() => setVersionsRetry((current) => current + 1)}
              type="button"
            >
              Retry
            </button>
          </div>
        ) : earlierVersions.length > 0 ? (
          <section className="mt-5" aria-labelledby="earlier-diagnosis-versions">
            <h3
              className="text-[12px] font-semibold text-[#716a65]"
              id="earlier-diagnosis-versions"
            >
              Earlier versions of this record
            </h3>
            <div className="mt-2 divide-y divide-[#eee9e5] rounded-[12px] border border-[#e5dfdb] px-3">
              {earlierVersions.map((version) => (
                <article className="py-3" key={version.version}>
                  <p className="break-words text-[13px] font-medium text-[#211b17]">
                    {version.label}
                  </p>
                  <p className="mt-1 text-[11px] text-[#827a74]">
                    {formatDiagnosisAuthor(
                      version.author.name,
                      version.author.title,
                    )}{" "}
                    · {formatDiagnosisDateTime(version.createdAt)}
                  </p>
                </article>
              ))}
            </div>
          </section>
        ) : null}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            className="h-[44px] rounded-[12px] border border-[#e5dfdb] bg-[#faf8f5] px-4 text-[14px] font-semibold text-[#625b56] disabled:opacity-60"
            disabled={saving}
            onClick={onCancel}
            type="button"
          >
            Cancel
          </button>
          <button
            className="h-[44px] rounded-[12px] bg-[#d94b00] px-4 text-[14px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            disabled={
              saving || value.trim() === record.label || !value.trim()
            }
            type="submit"
          >
            {saving ? "Saving..." : "Save changes"}
          </button>
        </div>
      </form>
    </div>
  );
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
              list={fieldKey === "nationality" ? "profile-nationality-options" : undefined}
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
          {fieldKey === "nationality" ? (
            <>
              <NationalityOptions id="profile-nationality-options" />
              <span className="mt-2 block text-[12px] font-normal text-[#827a74]">
                {NATIONALITY_HINT}
              </span>
            </>
          ) : null}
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
  currentUser,
  currentHospitalName,
}: {
  patient: ClinicalPatient;
  patientRecord: PatientDetail;
  profile: ClinicalPatientProfile;
  stats: { logCount: number; photoCount: number; lastVisit: string };
  patientTags?: PatientListTag[];
  currentUser: AuthMeUser | null;
  currentHospitalName: string | null;
}) {
  const router = useRouter();
  const [patientListHref, setPatientListHref] = useState("/doctor/patients");
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(PATIENT_LIST_URL_KEY);
      if (saved?.startsWith("/doctor/patients")) setPatientListHref(saved);
    } catch {
      // Keep the plain list link.
    }
  }, []);
  const [patientRecord, setPatientRecord] = useState(initialPatientRecord);
  const [editTarget, setEditTarget] = useState<
    (typeof PROFILE_FIELDS)[number]["key"] | null
  >(null);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState("");
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [savingField, setSavingField] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [diagnosisHistory, setDiagnosisHistory] = useState<
    PatientDiagnosisHistoryItem[]
  >([]);
  const [diagnosisStatus, setDiagnosisStatus] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const [diagnosisRetry, setDiagnosisRetry] = useState(0);
  const [showAddDiagnosis, setShowAddDiagnosis] = useState(false);
  const [diagnosisDraft, setDiagnosisDraft] = useState("");
  const [diagnosisPreviewAt, setDiagnosisPreviewAt] = useState("");
  const [diagnosisSuggestions, setDiagnosisSuggestions] = useState<string[]>([]);
  const [diagnosisSaving, setDiagnosisSaving] = useState(false);
  const [diagnosisError, setDiagnosisError] = useState("");
  const [editDiagnosisRecordId, setEditDiagnosisRecordId] = useState<
    string | null
  >(null);
  const [editDiagnosisDraft, setEditDiagnosisDraft] = useState("");
  const [editDiagnosisSaving, setEditDiagnosisSaving] = useState(false);
  const [editDiagnosisError, setEditDiagnosisError] = useState("");
  const [editDiagnosisConflict, setEditDiagnosisConflict] =
    useState<PatientDiagnosisCurrent | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const profileSectionRef = useRef<HTMLElement>(null);
  const diagnosisSuggestionRequest = useRef(0);

  const name = [patientRecord.firstName, patientRecord.lastName]
    .filter(Boolean)
    .join(" ");
  const hospitalNumber = patientRecord.patientHn;
  const profile: ClinicalPatientProfile = {
    ...initialProfile,
    gender: patientRecord.gender ?? "—",
    dateOfBirth: formatProfileDate(patientRecord.dateOfBirth),
    nationality: nationalityLabel(patientRecord.nationality),
    mobilePhone: patientRecord.mobilePhone ?? "—",
    emailAddress: patientRecord.email ?? "—",
    diagnosis: patientRecord.diagnosisLabel ?? "No diagnosis recorded",
  };

  useEffect(() => {
    let active = true;
    if (!diagnosisHistory.length) setDiagnosisStatus("loading");

    getPatientDiagnosisHistory(patientRecord.id)
      .then((history) => {
        if (!active) return;
        setDiagnosisHistory(history);
        setDiagnosisStatus("ready");
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiClientError && error.status === 401) {
          router.replace("/login");
          return;
        }
        setDiagnosisStatus("error");
      });

    return () => {
      active = false;
    };
  }, [patientRecord.id, diagnosisRetry, router]);

  useEffect(() => {
    if (!avatarUrl) return;
    return () => URL.revokeObjectURL(avatarUrl);
  }, [avatarUrl]);

  const editValue = editTarget
    ? getEditValue(editTarget, patientRecord)
    : "";
  const diagnosisEditRecord = diagnosisHistory.find(
    (record) => record.id === editDiagnosisRecordId,
  );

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

  function openAddDiagnosis() {
    const requestId = diagnosisSuggestionRequest.current + 1;
    diagnosisSuggestionRequest.current = requestId;
    setDiagnosisDraft("");
    setDiagnosisError("");
    setDiagnosisSuggestions([]);
    setDiagnosisPreviewAt(new Date().toISOString());
    setShowAddDiagnosis(true);
    getDiagnosisSuggestions(10)
      .then((suggestions) => {
        if (diagnosisSuggestionRequest.current === requestId) {
          setDiagnosisSuggestions(suggestions);
        }
      })
      .catch((error: unknown) => {
        if (diagnosisSuggestionRequest.current !== requestId) return;
        setDiagnosisSuggestions([]);
        if (error instanceof ApiClientError && error.status === 401) {
          router.replace("/login");
        }
      });
  }

  function closeAddDiagnosis() {
    diagnosisSuggestionRequest.current += 1;
    setDiagnosisError("");
    setDiagnosisSuggestions([]);
    setShowAddDiagnosis(false);
  }

  function openEditDiagnosis(record: PatientDiagnosisHistoryItem) {
    setEditDiagnosisRecordId(record.id);
    setEditDiagnosisDraft(record.label);
    setEditDiagnosisError("");
    setEditDiagnosisConflict(null);
  }

  function closeEditDiagnosis() {
    if (editDiagnosisSaving) return;
    setEditDiagnosisRecordId(null);
    setEditDiagnosisError("");
    setEditDiagnosisConflict(null);
  }

  async function addDiagnosis(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const label = diagnosisDraft.trim();
    if (diagnosisSaving) return;
    const validationError = getDiagnosisLabelError(diagnosisDraft);
    if (validationError) {
      setDiagnosisError(validationError);
      return;
    }
    if (!currentUser) {
      setDiagnosisError("Your account details are not available. Try again.");
      return;
    }

    setDiagnosisSaving(true);
    setDiagnosisError("");
    try {
      const result = await setPatientDiagnosis(patientRecord.id, label);
      if (!result.changed) {
        setDiagnosisError(
          "This matches the latest diagnosis. No new record was added.",
        );
        return;
      }

      setPatientRecord((current) => ({
        ...current,
        diagnosisLabel: result.label,
      }));
      setStatusMessage("Diagnosis record added.");
      closeAddDiagnosis();
      setDiagnosisDraft("");
      setDiagnosisRetry((current) => current + 1);
    } catch (error: unknown) {
      if (error instanceof ApiClientError && error.status === 401) {
        router.replace("/login");
        return;
      }
      setDiagnosisError(
        error instanceof Error
          ? error.message
          : "Could not add the diagnosis record. Try again.",
      );
    } finally {
      setDiagnosisSaving(false);
    }
  }

  async function saveDiagnosisEdit(labelValue: string) {
    if (!editDiagnosisRecordId || editDiagnosisSaving) return;
    const record = diagnosisHistory.find(
      (item) => item.id === editDiagnosisRecordId,
    );
    if (!record) {
      setEditDiagnosisError(
        "This diagnosis record is no longer available. Reload the history and try again.",
      );
      return;
    }

    const label = labelValue.trim();
    const validationError = getDiagnosisLabelError(labelValue);
    if (validationError) {
      setEditDiagnosisError(validationError);
      return;
    }

    setEditDiagnosisSaving(true);
    setEditDiagnosisError("");
    try {
      const result = await editPatientDiagnosis(
        patientRecord.id,
        record.id,
        { label, expectedVersion: record.version },
      );
      if (!result.changed) {
        setEditDiagnosisConflict(null);
        setEditDiagnosisError("This is already the current text.");
        return;
      }

      if (record.endedAt === null) {
        setPatientRecord((current) => ({
          ...current,
          diagnosisLabel: result.label ?? label,
        }));
      }
      setStatusMessage("Diagnosis record updated.");
      setEditDiagnosisRecordId(null);
      setEditDiagnosisConflict(null);
      setDiagnosisRetry((current) => current + 1);
    } catch (error: unknown) {
      if (error instanceof ApiClientError && error.status === 401) {
        router.replace("/login");
        return;
      }

      if (
        error instanceof ApiClientError &&
        error.status === 409 &&
        error.code === "STALE"
      ) {
        const latest = getStaleDiagnosisCurrent(error.responseBody);
        if (latest && latest.id === record.id) {
          setDiagnosisHistory((history) =>
            history.map((item) =>
              item.id === latest.id
                ? { ...item, label: latest.label, version: latest.version }
                : item,
            ),
          );
          if (record.endedAt === null) {
            setPatientRecord((current) => ({
              ...current,
              diagnosisLabel: latest.label,
            }));
          }
          setEditDiagnosisConflict(latest);
          setEditDiagnosisError("");
          setDiagnosisRetry((current) => current + 1);
          return;
        }
      }

      setEditDiagnosisError(
        error instanceof Error
          ? error.message
          : "Could not save this diagnosis record. Try again.",
      );
    } finally {
      setEditDiagnosisSaving(false);
    }
  }

  function useLatestDiagnosisText() {
    if (!editDiagnosisConflict) return;
    setEditDiagnosisDraft(editDiagnosisConflict.label);
    setEditDiagnosisConflict(null);
    setEditDiagnosisError("");
  }

  function keepMineAndSaveDiagnosis() {
    void saveDiagnosisEdit(editDiagnosisDraft);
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
            href={patientListHref}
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

        <PatientTagsSection
          initialTags={patientTags ?? []}
          patientId={patientRecord.id}
        />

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
          aria-labelledby="diagnoses-heading"
          className="mt-[23px] overflow-hidden rounded-[18px] border border-[#e5dfdb] bg-white px-[14px] sm:px-[18px]"
        >
          <div className="flex min-h-[58px] items-center justify-between gap-3 border-b border-[#eee9e5] py-3">
            <h2
              className="text-[12px] font-bold tracking-[0.1em] text-[#827a74] sm:text-[13px]"
              id="diagnoses-heading"
            >
              DIAGNOSES · {diagnosisHistory.length}
            </h2>
            <button
              className="inline-flex h-[36px] items-center gap-[5px] rounded-full bg-[#d94b00] px-4 text-[13px] font-semibold text-white transition hover:bg-[#c94300] disabled:cursor-not-allowed disabled:opacity-50"
              onClick={openAddDiagnosis}
              type="button"
            >
              <span aria-hidden="true" className="text-[17px] leading-none">
                +
              </span>
              Add
            </button>
          </div>

          {diagnosisStatus === "loading" && diagnosisHistory.length === 0 ? (
            <p className="py-5 text-[13px] text-[#827a74]">
              Loading diagnosis history...
            </p>
          ) : null}
          {diagnosisStatus === "error" ? (
            <div className="flex flex-wrap items-center justify-between gap-3 py-4">
              <p className="text-[13px] text-[#b42318]" role="alert">
                Could not load diagnosis history.
              </p>
              <button
                className="text-[13px] font-semibold text-[#d94b00] underline underline-offset-2"
                onClick={() => setDiagnosisRetry((current) => current + 1)}
                type="button"
              >
                Retry
              </button>
            </div>
          ) : null}
          {diagnosisStatus === "ready" && diagnosisHistory.length === 0 ? (
            <p className="py-5 text-[13px] text-[#827a74]">
              No diagnosis records yet.
            </p>
          ) : null}
          {diagnosisHistory.length > 0 ? (
            <div>
              {diagnosisHistory.map((record, index) => (
                <article
                  className={`py-[14px] ${
                    index < diagnosisHistory.length - 1
                      ? "border-b border-[#eee9e5]"
                      : ""
                  }`}
                  key={record.id}
                >
                  <div className="flex flex-wrap items-start gap-2">
                    <p className="min-w-0 flex-1 text-[14px] font-semibold leading-[1.4] text-[#211b17] sm:text-[15px]">
                      {record.label}
                    </p>
                    {record.endedAt === null && (
                      <span className="rounded-full bg-[#fff0e8] px-[8px] py-[3px] text-[10px] font-semibold text-[#d94b00]">
                        Latest
                      </span>
                    )}
                    <button
                      aria-label={`Edit diagnosis record by ${record.createdBy.name}`}
                      className="flex size-[30px] shrink-0 items-center justify-center rounded-full text-[#827a74] transition hover:bg-[#faf8f5] hover:text-[#d94b00] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#c95708]"
                      onClick={() => openEditDiagnosis(record)}
                      type="button"
                    >
                      <ClinicalIcon className="size-[15px]" name="edit" />
                    </button>
                  </div>
                  <p className="mt-[5px] text-[12px] text-[#827a74] sm:text-[13px]">
                    {formatDiagnosisAuthor(
                      record.createdBy.name,
                      record.createdBy.title,
                    )}{" "}
                    ·{" "}
                    {formatDiagnosisDateTime(record.createdAt)}
                  </p>
                  {record.editedBy && record.editedAt ? (
                    <p className="mt-1 text-[12px] italic text-[#827a74] sm:text-[13px]">
                      Edited by{" "}
                      {formatDiagnosisAuthor(
                        record.editedBy.name,
                        record.editedBy.title,
                      )}{" "}
                      · {formatDiagnosisDateTime(record.editedAt)}
                    </p>
                  ) : null}
                </article>
              ))}
            </div>
          ) : null}
        </section>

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

      {showAddDiagnosis && (
        <DiagnosisAddSheet
          currentUser={currentUser}
          error={diagnosisError}
          hospitalName={currentHospitalName}
          onCancel={closeAddDiagnosis}
          onChange={(value) => {
            setDiagnosisDraft(value);
            setDiagnosisError("");
          }}
          onSubmit={addDiagnosis}
          onSelectSuggestion={(value) => {
            setDiagnosisDraft(value);
            setDiagnosisError("");
          }}
          recordedAt={diagnosisPreviewAt}
          saving={diagnosisSaving}
          suggestions={diagnosisSuggestions}
          value={diagnosisDraft}
        />
      )}

      {diagnosisEditRecord ? (
        <DiagnosisEditSheet
          conflictCurrent={editDiagnosisConflict}
          error={editDiagnosisError}
          onCancel={closeEditDiagnosis}
          onChange={(value) => {
            setEditDiagnosisDraft(value);
            setEditDiagnosisError("");
          }}
          onKeepMine={keepMineAndSaveDiagnosis}
          onSubmit={(event) => {
            event.preventDefault();
            void saveDiagnosisEdit(editDiagnosisDraft);
          }}
          onUseLatest={useLatestDiagnosisText}
          patientId={patientRecord.id}
          record={diagnosisEditRecord}
          saving={editDiagnosisSaving}
          value={editDiagnosisDraft}
        />
      ) : null}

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
