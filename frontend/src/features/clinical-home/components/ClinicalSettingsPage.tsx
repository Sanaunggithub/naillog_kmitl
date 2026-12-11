"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { ApiClientError } from "@/lib/api-client";
import {
  requestHospitalEmailChange,
  getMyAccount,
  updateMyAccount,
  type IdentityDocumentType,
  type MyAccountHospital,
  type MyAccountResponse,
  type UpdateMyAccountInput,
} from "@/features/account/api/account";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import ClinicalBottomNavigation from "@/features/clinical-home/components/ClinicalBottomNavigation";
import { CLINICAL_SETTINGS_TAGS } from "@/features/clinical-home/data/clinical-settings";
import useClinicalIdentity, {
  getClinicalDisplayName,
  getClinicalInitials,
  getClinicalRoleLabel,
} from "@/features/clinical-home/hooks/useClinicalIdentity";

type ProfileField =
  | "firstName"
  | "lastName"
  | "title"
  | "gender"
  | "phoneNumber"
  | "identityDocumentNumber"
  | "medicalLicenseNumber";

type ProfileEditDraft = {
  firstName: string;
  lastName: string;
  title: string;
  gender: "" | "male" | "female" | "other";
  phoneNumber: string;
  identityDocumentType: IdentityDocumentType;
  identityDocumentNumber: string;
  replaceIdentity: boolean;
  clearIdentity: boolean;
  medicalLicenseNumber: string;
  replaceLicense: boolean;
  clearLicense: boolean;
};

type FieldErrors = Partial<Record<ProfileField, string>>;

const INPUT_CLASS =
  "h-[40px] w-full min-w-0 rounded-[10px] border border-[#e5dfdb] bg-white px-[10px] text-[14px] text-[#211b17] outline-none transition focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15";

function ProfileDetail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-5 border-t border-[#e5dfdb] py-[11px] text-[14px] sm:text-[15px]">
      <span className="text-[#716a65]">{label}</span>
      <span className="text-right font-medium text-[#211b17]">{value}</span>
    </div>
  );
}

function ProfileEditRow({
  children,
  error,
  label,
}: {
  children: ReactNode;
  error?: string;
  label: string;
}) {
  return (
    <div className="flex flex-col gap-2 border-t border-[#e5dfdb] py-[11px] text-[14px] sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:text-[15px]">
      <span className="shrink-0 text-[#716a65]">{label}</span>
      <div className="min-w-0 flex-1">
        {children}
        {error && (
          <p className="mt-1 text-[12px] leading-[1.4] text-[#b42318]" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

function createEditDraft(account: MyAccountResponse): ProfileEditDraft {
  return {
    firstName: account.firstName,
    lastName: account.lastName,
    title: account.title ?? "",
    gender: account.gender ?? "",
    phoneNumber: account.phoneNumber ?? "",
    identityDocumentType:
      account.identityDocumentType ?? "thai_national_id",
    identityDocumentNumber: "",
    replaceIdentity: false,
    clearIdentity: false,
    medicalLicenseNumber: "",
    replaceLicense: false,
    clearLicense: false,
  };
}

function validateThaiNationalId(value: string) {
  if (!/^\d{13}$/.test(value)) return false;
  const sum = [...value.slice(0, 12)].reduce(
    (total, digit, index) => total + Number(digit) * (13 - index),
    0,
  );
  return (11 - (sum % 11)) % 10 === Number(value[12]);
}

function normalizePhone(value: string) {
  if (!value.trim()) return null;
  const compact = value.trim().replace(/[\s()-]/g, "");
  const normalized = compact.startsWith("+")
    ? compact
    : compact.startsWith("0")
      ? `+66${compact.slice(1)}`
      : compact.startsWith("66")
        ? `+${compact}`
        : `+66${compact}`;
  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) return null;
  return normalized;
}

function validateProfileDraft(
  draft: ProfileEditDraft,
  account: MyAccountResponse,
): FieldErrors {
  const errors: FieldErrors = {};
  const firstName = draft.firstName.trim();
  const lastName = draft.lastName.trim();
  const title = draft.title.trim();
  const phone = draft.phoneNumber.trim();

  if (!firstName) errors.firstName = "First name is required.";
  else if (firstName.length > 60) errors.firstName = "Use 60 characters or fewer.";
  if (!lastName) errors.lastName = "Last name is required.";
  else if (lastName.length > 60) errors.lastName = "Use 60 characters or fewer.";
  if (title.length > 40) errors.title = "Use 40 characters or fewer.";
  if (phone.length > 32 || (phone && !normalizePhone(phone))) {
    errors.phoneNumber =
      "Enter a valid phone number, including a country code if needed.";
  }

  if (draft.replaceIdentity && !draft.clearIdentity) {
    const identity = draft.identityDocumentNumber.trim().toUpperCase();
    if (identity && draft.identityDocumentType === "thai_national_id") {
      if (!validateThaiNationalId(identity)) {
        errors.identityDocumentNumber =
          "Enter a valid 13-digit Thai national ID.";
      }
    } else if (
      identity &&
      !/^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{6,20}$/.test(identity)
    ) {
      errors.identityDocumentNumber =
        "Passport must be 6–20 letters and digits, including a letter and a number.";
    }
  }

  if (draft.replaceLicense && !draft.clearLicense) {
    const license = draft.medicalLicenseNumber.trim().toUpperCase();
    if (license && !/^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{2,30}$/.test(license)) {
      errors.medicalLicenseNumber =
        "License must be 2–30 letters and digits, including a letter and a number.";
    }
  }

  if (
    draft.replaceIdentity &&
    draft.identityDocumentType !== account.identityDocumentType &&
    !draft.identityDocumentNumber.trim()
  ) {
    errors.identityDocumentNumber =
      "Enter a new number when changing document type.";
  }

  return errors;
}

function isProfileDirty(draft: ProfileEditDraft, account: MyAccountResponse) {
  return (
    draft.firstName.trim() !== account.firstName ||
    draft.lastName.trim() !== account.lastName ||
    (draft.title.trim() || null) !== account.title ||
    (draft.gender || null) !== account.gender ||
    draft.phoneNumber.trim() !== (account.phoneNumber ?? "") ||
    draft.clearIdentity ||
    (draft.replaceIdentity &&
      (Boolean(draft.identityDocumentNumber.trim()) ||
        draft.identityDocumentType !== account.identityDocumentType)) ||
    draft.clearLicense ||
    (draft.replaceLicense && Boolean(draft.medicalLicenseNumber.trim()))
  );
}

function mergeUpdatedAccount(
  updated: MyAccountResponse,
  previous: MyAccountResponse,
): MyAccountResponse {
  if (!updated.currentHospital) return updated;
  const hospitalDetails = updated.hospitals.find(
    ({ hospitalId }) => hospitalId === updated.currentHospital?.hospitalId,
  );
  const previousDetails = previous.hospitals.find(
    ({ hospitalId }) => hospitalId === updated.currentHospital?.hospitalId,
  );
  return {
    ...updated,
    currentHospital: {
      ...previousDetails,
      ...hospitalDetails,
      ...updated.currentHospital,
    },
  };
}

function getProfileErrorMessage(error: unknown) {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof Error) return error.message;
  return "Could not save your account details. Please try again.";
}

function getServerFieldErrors(message: string): FieldErrors {
  const errors: FieldErrors = {};
  for (const detail of message.split(/,\s*/)) {
    const lower = detail.toLowerCase();
    const field =
      lower.includes("firstname") || lower.includes("first name")
        ? "firstName"
        : lower.includes("lastname") || lower.includes("last name")
          ? "lastName"
          : lower.includes("gender")
            ? "gender"
            : lower.includes("phone")
              ? "phoneNumber"
              : lower.includes("identity") ||
                  lower.includes("passport") ||
                  lower.includes("national id")
                ? "identityDocumentNumber"
                : lower.includes("license")
                  ? "medicalLicenseNumber"
                  : lower.includes("title")
                    ? "title"
                    : null;
    if (field) {
      errors[field] = errors[field] ? `${errors[field]} ${detail}` : detail;
    }
  }
  return errors;
}

function getEmailErrorMessage(error: unknown) {
  if (error instanceof ApiClientError && error.status === 409) {
    return "This email address is already in use.";
  }
  return getProfileErrorMessage(error);
}

function HospitalCard({
  email,
  emailDraft,
  emailError,
  emailNotice,
  emailRetryable,
  isCurrent,
  isEditingEmail,
  isSavingEmail,
  name,
  onCancelEmail,
  onEmailChange,
  onEmailSubmit,
  onStartEmailChange,
  roles,
}: {
  email?: string;
  emailDraft: string;
  emailError: string;
  emailNotice: string;
  emailRetryable: boolean;
  isCurrent: boolean;
  isEditingEmail: boolean;
  isSavingEmail: boolean;
  name: string;
  onCancelEmail: () => void;
  onEmailChange: (value: string) => void;
  onEmailSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onStartEmailChange: () => void;
  roles: string[];
}) {
  const emailFormRef = useRef<HTMLFormElement>(null);

  return (
    <article
      className={`rounded-[20px] border bg-white p-[16px] sm:p-[18px] ${
        isCurrent
          ? "border-[#f45b0a] ring-2 ring-[#f45b0a]/15"
          : "border-[#e5dfdb]"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[15px] font-semibold leading-[1.35] text-[#211b17] sm:text-[16px]">
          {name}
        </h3>
        {isCurrent && (
          <span className="shrink-0 rounded-full bg-[#d94b00] px-[10px] py-[4px] text-[10px] font-semibold leading-[1.2] text-white">
            Current
          </span>
        )}
      </div>

      {roles.length > 0 && (
        <ul
          aria-label={`${name} roles`}
          className="mt-[8px] flex flex-wrap gap-[6px]"
        >
          {roles.map((role) => (
            <li
              className="rounded-full bg-[#fde9e1] px-[10px] py-[4px] text-[11px] font-semibold leading-[1.2] text-[#c44700]"
              key={role}
            >
              {role}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-[12px] flex items-center justify-between gap-3 border-t border-[#e5dfdb] pt-[12px]">
        {isEditingEmail ? (
          <form
            className="min-w-0 flex-1"
            onSubmit={onEmailSubmit}
            ref={emailFormRef}
          >
            <label className="sr-only" htmlFor={`email-${name}`}>
              New email for {name}
            </label>
            <input
              autoComplete="email"
              className={INPUT_CLASS}
              id={`email-${name}`}
              maxLength={254}
              onChange={(event) => onEmailChange(event.target.value)}
              placeholder="New email address"
              type="email"
              value={emailDraft}
            />
            {emailError && (
              <p className="mt-1 text-[12px] leading-[1.4] text-[#b42318]" role="alert">
                {emailError}
              </p>
            )}
            {emailNotice && (
              <p className="mt-1 text-[12px] leading-[1.4] text-[#276749]" role="status">
                {emailNotice}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-3">
              <button
                className="text-[13px] font-semibold text-[#d94b00] disabled:opacity-50"
                disabled={isSavingEmail || !emailDraft.trim()}
                type="submit"
              >
                {isSavingEmail ? "Sending…" : "Send confirmation"}
              </button>
              <button
                className="text-[13px] font-semibold text-[#716a65]"
                onClick={onCancelEmail}
                type="button"
              >
                Cancel
              </button>
            </div>
            {emailRetryable && (
              <button
                className="mt-2 text-[12px] font-semibold text-[#d94b00] underline"
                disabled={isSavingEmail}
                onClick={() => emailFormRef.current?.requestSubmit()}
                type="button"
              >
                Retry
              </button>
            )}
          </form>
        ) : (
          <>
            <div className="flex min-w-0 items-center gap-[9px] text-[#716a65]">
              <ClinicalIcon className="size-[16px] shrink-0" name="mail" />
              {email?.trim() && (
                <span className="truncate text-[13px] text-[#39332f] sm:text-[14px]">
                  {email}
                </span>
              )}
            </div>
            <button
              className="shrink-0 px-[3px] py-[5px] text-[13px] font-semibold text-[#d94b00] transition hover:text-[#ae3e00] focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
              onClick={onStartEmailChange}
              type="button"
            >
              Change
            </button>
          </>
        )}
      </div>
    </article>
  );
}

export default function ClinicalSettingsPage() {
  const router = useRouter();
  const { snapshot: identitySnapshot, retry: retryIdentity } =
    useClinicalIdentity();
  const [account, setAccount] = useState<MyAccountResponse | null>(null);
  const [accountLoading, setAccountLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const loadedAttempt = useRef(-1);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editDraft, setEditDraft] = useState<ProfileEditDraft | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [profileError, setProfileError] = useState("");
  const [profileSuccess, setProfileSuccess] = useState("");
  const [profileRetryable, setProfileRetryable] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [emailEditHospitalId, setEmailEditHospitalId] = useState<string | null>(
    null,
  );
  const [emailDraft, setEmailDraft] = useState("");
  const [emailError, setEmailError] = useState("");
  const [emailNotice, setEmailNotice] = useState("");
  const [emailRetryable, setEmailRetryable] = useState(false);
  const [isSavingEmail, setIsSavingEmail] = useState(false);

  useEffect(() => {
    if (identitySnapshot.status !== "ready") return;
    if (loadedAttempt.current === loadAttempt) return;
    loadedAttempt.current = loadAttempt;

    let active = true;
    setAccountLoading(true);
    setLoadError("");
    getMyAccount()
      .then((response) => {
        if (active) setAccount(response);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiClientError && error.status === 401) {
          router.replace("/login");
          return;
        }
        setLoadError(getProfileErrorMessage(error));
      })
      .finally(() => {
        if (active) setAccountLoading(false);
      });

    return () => {
      active = false;
    };
  }, [identitySnapshot.status, loadAttempt, router]);

  const profileDirty =
    Boolean(account && editDraft && isProfileDirty(editDraft, account));
  const emailHospital = account?.hospitals.find(
    (hospital) => hospital.hospitalId === emailEditHospitalId,
  );
  const emailDirty = Boolean(
    emailHospital?.email &&
      emailDraft.trim() &&
      emailDraft.trim().toLowerCase() !== emailHospital.email.toLowerCase(),
  );
  const hasUnsavedChanges = profileDirty || emailDirty;

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const preventUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", preventUnload);
    return () => window.removeEventListener("beforeunload", preventUnload);
  }, [hasUnsavedChanges]);

  function handleNavigationClick(event: ReactMouseEvent<HTMLDivElement>) {
    if (!hasUnsavedChanges || !(event.target instanceof Element)) return;
    const link = event.target.closest("a");
    if (!link || link.href === window.location.href) return;
    if (
      !window.confirm(
        "You have unsaved changes. Discard them and leave, or keep editing?",
      )
    ) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  function retryAccountLoad() {
    setLoadError("");
    setLoadAttempt((attempt) => attempt + 1);
    if (identitySnapshot.status !== "ready") {
      void retryIdentity();
    }
  }

  function beginProfileEdit(replace?: "identity" | "license") {
    if (!account) return;
    const draft = createEditDraft(account);
    if (replace === "identity") draft.replaceIdentity = true;
    if (replace === "license") draft.replaceLicense = true;
    setEditDraft(draft);
    setFieldErrors({});
    setProfileError("");
    setProfileSuccess("");
    setProfileRetryable(false);
    setIsEditingProfile(true);
  }

  function cancelProfileEdit() {
    setIsEditingProfile(false);
    setEditDraft(null);
    setFieldErrors({});
    setProfileError("");
    setProfileRetryable(false);
  }

  function updateEditDraft(values: Partial<ProfileEditDraft>) {
    setEditDraft((current) => (current ? { ...current, ...values } : current));
    setFieldErrors((current) => {
      const next = { ...current };
      Object.keys(values).forEach((key) => {
        if (key === "firstName") delete next.firstName;
        if (key === "lastName") delete next.lastName;
        if (key === "title") delete next.title;
        if (key === "gender") delete next.gender;
        if (key === "phoneNumber") delete next.phoneNumber;
        if (
          key === "identityDocumentType" ||
          key === "identityDocumentNumber" ||
          key === "replaceIdentity" ||
          key === "clearIdentity"
        ) {
          delete next.identityDocumentNumber;
        }
        if (
          key === "medicalLicenseNumber" ||
          key === "replaceLicense" ||
          key === "clearLicense"
        ) {
          delete next.medicalLicenseNumber;
        }
      });
      return next;
    });
    setProfileError("");
    setProfileRetryable(false);
  }

  async function saveProfile() {
    if (!account || !editDraft || !profileDirty || isSavingProfile) return;
    setProfileSuccess("");
    setProfileError("");
    setProfileRetryable(false);

    const validationErrors = validateProfileDraft(editDraft, account);
    setFieldErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    const changes: UpdateMyAccountInput = {};
    if (editDraft.firstName.trim() !== account.firstName) {
      changes.firstName = editDraft.firstName.trim();
    }
    if (editDraft.lastName.trim() !== account.lastName) {
      changes.lastName = editDraft.lastName.trim();
    }
    const title = editDraft.title.trim() || null;
    if (title !== account.title) changes.title = title;
    const gender = editDraft.gender || null;
    if (gender !== account.gender) changes.gender = gender;
    if (editDraft.phoneNumber.trim() !== (account.phoneNumber ?? "")) {
      changes.phoneNumber = normalizePhone(editDraft.phoneNumber);
    }
    if (editDraft.clearIdentity) {
      changes.identityDocumentType = null;
      changes.identityDocumentNumber = null;
    } else if (editDraft.replaceIdentity) {
      const number = editDraft.identityDocumentNumber.trim().toUpperCase();
      if (number) {
        changes.identityDocumentType = editDraft.identityDocumentType;
        changes.identityDocumentNumber = number;
      }
    }
    if (editDraft.clearLicense) {
      changes.medicalLicenseNumber = null;
    } else if (editDraft.replaceLicense) {
      const number = editDraft.medicalLicenseNumber.trim().toUpperCase();
      if (number) changes.medicalLicenseNumber = number;
    }

    setIsSavingProfile(true);
    try {
      const updated = await updateMyAccount(changes);
      setAccount(mergeUpdatedAccount(updated, account));
      setIsEditingProfile(false);
      setEditDraft(null);
      setFieldErrors({});
      setProfileSuccess("Account details saved.");
      await retryIdentity();
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) {
        router.replace("/login");
        return;
      }
      if (error instanceof ApiClientError && error.status === 409) {
        const identifierFields = [
          changes.identityDocumentNumber !== undefined,
          changes.medicalLicenseNumber !== undefined,
        ];
        if (identifierFields.filter(Boolean).length === 1) {
          setFieldErrors(
            changes.identityDocumentNumber !== undefined
              ? {
                  identityDocumentNumber:
                    "This ID/passport number is already in use.",
                }
              : {
                  medicalLicenseNumber:
                    "This medical license number is already in use.",
                },
          );
        } else {
          setProfileError("One or more identifiers are already in use.");
        }
        return;
      }
      if (error instanceof ApiClientError && error.status === 400) {
        const serverErrors = getServerFieldErrors(error.message);
        if (Object.keys(serverErrors).length > 0) {
          setFieldErrors(serverErrors);
        } else {
          setProfileError(error.message);
        }
        return;
      }
      setProfileError(getProfileErrorMessage(error));
      setProfileRetryable(
        error instanceof ApiClientError &&
          (error.kind === "network" || error.kind === "server"),
      );
    } finally {
      setIsSavingProfile(false);
    }
  }

  function beginEmailEdit(hospitalId: string) {
    if (
      emailDirty &&
      emailEditHospitalId !== hospitalId &&
      !window.confirm(
        "You have an unsaved email change. Discard it and continue, or keep editing?",
      )
    ) {
      return;
    }
    setEmailEditHospitalId(hospitalId);
    setEmailDraft("");
    setEmailError("");
    setEmailNotice("");
    setEmailRetryable(false);
  }

  function cancelEmailEdit() {
    setEmailEditHospitalId(null);
    setEmailDraft("");
    setEmailError("");
    setEmailNotice("");
    setEmailRetryable(false);
  }

  async function submitEmailChange(
    hospitalId: string,
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (isSavingEmail || !emailDraft.trim()) return;
    setEmailError("");
    setEmailNotice("");
    setEmailRetryable(false);

    const newEmail = emailDraft.trim();
    if (newEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
      setEmailError("Enter a valid email address.");
      return;
    }
    const currentEmail = account?.hospitals.find(
      (hospital) => hospital.hospitalId === hospitalId,
    )?.email;
    if (currentEmail?.toLowerCase() === newEmail.toLowerCase()) {
      setEmailError("Enter an email address different from the current one.");
      return;
    }

    setIsSavingEmail(true);
    try {
      await requestHospitalEmailChange(hospitalId, newEmail);
      setEmailNotice(
        "We sent a confirmation link to the new address. Your email will change after you confirm it.",
      );
      setEmailDraft("");
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) {
        router.replace("/login");
        return;
      }
      setEmailError(getEmailErrorMessage(error));
      setEmailRetryable(
        error instanceof ApiClientError &&
          (error.kind === "network" || error.kind === "server"),
      );
    } finally {
      setIsSavingEmail(false);
    }
  }

  return (
    <div onClickCapture={handleNavigationClick}>
      <main className="min-h-screen bg-[#faf8f5] pb-[106px] sm:pb-[112px]">
        <div className="mx-auto w-full max-w-[960px] px-6 pb-8 pt-[24px] sm:px-8 sm:pt-[30px] lg:px-12 lg:pt-[38px]">
          <h1 className="text-[26px] font-semibold leading-[1.2] tracking-[-0.03em] text-[#211b17] sm:text-[30px]">
            Settings
          </h1>

          {!account && identitySnapshot.status === "error" ? (
            <div className="mt-[20px]" role="alert">
              <p className="text-[14px] text-[#b42318]">
                {loadError || "Unable to load your account details."}
              </p>
              <button
                className="mt-3 text-[14px] font-semibold text-[#d94b00] underline"
                onClick={retryAccountLoad}
                type="button"
              >
                Retry
              </button>
            </div>
          ) : !account &&
            (accountLoading || identitySnapshot.status === "loading") ? (
            <p
              aria-live="polite"
              className="mt-[20px] text-[14px] text-[#716a65]"
            >
              Loading account…
            </p>
          ) : loadError ? (
            <div className="mt-[20px]" role="alert">
              <p className="text-[14px] text-[#b42318]">
                {loadError}
              </p>
              <button
                className="mt-3 text-[14px] font-semibold text-[#d94b00] underline"
                onClick={retryAccountLoad}
                type="button"
              >
                Retry
              </button>
            </div>
          ) : account ? (
            <>
              <section
                aria-label="Profile"
                className="mt-[20px] rounded-[21px] border border-[#e5dfdb] bg-white p-[18px] sm:mt-[23px] sm:p-[21px]"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex size-[62px] items-center justify-center rounded-full bg-[#f45b0a] text-[18px] font-semibold text-white">
                    {getClinicalInitials(account)}
                  </div>
                  <div className="flex items-center gap-2">
                    {isEditingProfile ? (
                      <>
                        <button
                          className="inline-flex h-[37px] items-center gap-[7px] rounded-full bg-[#fde9e1] px-[13px] text-[13px] font-semibold text-[#d94b00] transition hover:bg-[#fbded2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
                          disabled={isSavingProfile}
                          onClick={cancelProfileEdit}
                          type="button"
                        >
                          Cancel
                        </button>
                        <button
                          className="inline-flex h-[37px] items-center gap-[7px] rounded-full bg-[#fde9e1] px-[13px] text-[13px] font-semibold text-[#d94b00] transition hover:bg-[#fbded2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] disabled:opacity-50"
                          disabled={!profileDirty || isSavingProfile}
                          onClick={() => void saveProfile()}
                          type="button"
                        >
                          {isSavingProfile ? "Saving…" : "Save"}
                        </button>
                      </>
                    ) : (
                      <button
                        className="inline-flex h-[37px] items-center gap-[7px] rounded-full bg-[#fde9e1] px-[13px] text-[13px] font-semibold text-[#d94b00] transition hover:bg-[#fbded2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
                        onClick={() => beginProfileEdit()}
                        type="button"
                      >
                        <ClinicalIcon className="size-[15px]" name="edit" />
                        Edit
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-[12px]">
                  <h2 className="text-[17px] font-semibold leading-[1.35] text-[#211b17] sm:text-[18px]">
                    {getClinicalDisplayName(account)}
                  </h2>
                  <p className="mt-[2px] text-[13px] leading-[1.4] text-[#716a65] sm:text-[14px]">
                    {account.currentHospital
                      ? `${getClinicalRoleLabel(account.currentRole)} at ${account.currentHospital.hospitalName} (current)`
                      : getClinicalRoleLabel(account.currentRole)}
                  </p>
                </div>

                {isEditingProfile && editDraft ? (
                  <div className="mt-[11px]">
                    <ProfileEditRow
                      error={fieldErrors.firstName}
                      label="First name"
                    >
                      <input
                        autoComplete="given-name"
                        className={INPUT_CLASS}
                        maxLength={60}
                        onChange={(event) =>
                          updateEditDraft({ firstName: event.target.value })
                        }
                        value={editDraft.firstName}
                      />
                    </ProfileEditRow>
                    <ProfileEditRow
                      error={fieldErrors.lastName}
                      label="Last name"
                    >
                      <input
                        autoComplete="family-name"
                        className={INPUT_CLASS}
                        maxLength={60}
                        onChange={(event) =>
                          updateEditDraft({ lastName: event.target.value })
                        }
                        value={editDraft.lastName}
                      />
                    </ProfileEditRow>
                    {account.currentRole === "doctor" && (
                      <ProfileEditRow error={fieldErrors.title} label="Title">
                        <input
                          className={INPUT_CLASS}
                          maxLength={40}
                          onChange={(event) =>
                            updateEditDraft({ title: event.target.value })
                          }
                          value={editDraft.title}
                        />
                      </ProfileEditRow>
                    )}
                    <ProfileEditRow error={fieldErrors.gender} label="Gender">
                      <select
                        className={INPUT_CLASS}
                        onChange={(event) =>
                          updateEditDraft({
                            gender: event.target.value as ProfileEditDraft["gender"],
                          })
                        }
                        value={editDraft.gender}
                      >
                        <option value="">Not specified</option>
                        <option value="male">Male</option>
                        <option value="female">Female</option>
                        <option value="other">Other</option>
                      </select>
                    </ProfileEditRow>
                    <ProfileEditRow
                      error={fieldErrors.phoneNumber}
                      label="Phone"
                    >
                      <input
                        autoComplete="tel"
                        className={INPUT_CLASS}
                        maxLength={32}
                        onChange={(event) =>
                          updateEditDraft({ phoneNumber: event.target.value })
                        }
                        placeholder="+66… or another country code"
                        type="tel"
                        value={editDraft.phoneNumber}
                      />
                    </ProfileEditRow>
                    <ProfileEditRow
                      error={fieldErrors.identityDocumentNumber}
                      label="National ID / Passport"
                    >
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {account.identityDocumentNumber && (
                          <span className="font-medium text-[#211b17]">
                            {account.identityDocumentNumber}
                          </span>
                        )}
                        {editDraft.clearIdentity ? (
                          <>
                            <span className="text-[12px] text-[#716a65]">
                              Will be cleared
                            </span>
                            <button
                              className="text-[12px] font-semibold text-[#d94b00]"
                              onClick={() =>
                                updateEditDraft({ clearIdentity: false })
                              }
                              type="button"
                            >
                              Undo
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              className="text-[12px] font-semibold text-[#d94b00]"
                              onClick={() =>
                                updateEditDraft({
                                  replaceIdentity: true,
                                  clearIdentity: false,
                                })
                              }
                              type="button"
                            >
                              {account.identityDocumentNumber ? "Replace" : "Add"}
                            </button>
                            {account.identityDocumentNumber && (
                              <button
                                className="text-[12px] font-semibold text-[#716a65]"
                                onClick={() =>
                                  updateEditDraft({
                                    clearIdentity: true,
                                    replaceIdentity: false,
                                  })
                                }
                                type="button"
                              >
                                Clear
                              </button>
                            )}
                          </>
                        )}
                      </div>
                      {editDraft.replaceIdentity && !editDraft.clearIdentity && (
                        <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(130px,0.7fr)_minmax(0,1.3fr)]">
                          <select
                            aria-label="Identity document type"
                            className={INPUT_CLASS}
                            onChange={(event) =>
                              updateEditDraft({
                                identityDocumentType: event.target
                                  .value as IdentityDocumentType,
                              })
                            }
                            value={editDraft.identityDocumentType}
                          >
                            <option value="thai_national_id">
                              Thai national ID
                            </option>
                            <option value="passport">Passport</option>
                          </select>
                          <input
                            autoComplete="off"
                            className={INPUT_CLASS}
                            maxLength={20}
                            onChange={(event) =>
                              updateEditDraft({
                                identityDocumentNumber: event.target.value,
                              })
                            }
                            placeholder="Enter full number"
                            value={editDraft.identityDocumentNumber}
                          />
                        </div>
                      )}
                    </ProfileEditRow>
                    {account.currentRole === "doctor" && (
                      <ProfileEditRow
                        error={fieldErrors.medicalLicenseNumber}
                        label="Medical license no."
                      >
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {account.medicalLicenseNumber && (
                            <span className="font-medium text-[#211b17]">
                              {account.medicalLicenseNumber}
                            </span>
                          )}
                          {editDraft.clearLicense ? (
                            <>
                              <span className="text-[12px] text-[#716a65]">
                                Will be cleared
                              </span>
                              <button
                                className="text-[12px] font-semibold text-[#d94b00]"
                                onClick={() =>
                                  updateEditDraft({ clearLicense: false })
                                }
                                type="button"
                              >
                                Undo
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                className="text-[12px] font-semibold text-[#d94b00]"
                                onClick={() =>
                                  updateEditDraft({
                                    replaceLicense: true,
                                    clearLicense: false,
                                  })
                                }
                                type="button"
                              >
                                {account.medicalLicenseNumber ? "Replace" : "Add"}
                              </button>
                              {account.medicalLicenseNumber && (
                                <button
                                  className="text-[12px] font-semibold text-[#716a65]"
                                  onClick={() =>
                                    updateEditDraft({
                                      clearLicense: true,
                                      replaceLicense: false,
                                    })
                                  }
                                  type="button"
                                >
                                  Clear
                                </button>
                              )}
                            </>
                          )}
                        </div>
                        {editDraft.replaceLicense && !editDraft.clearLicense && (
                          <input
                            autoComplete="off"
                            className={`${INPUT_CLASS} mt-2`}
                            maxLength={30}
                            onChange={(event) =>
                              updateEditDraft({
                                medicalLicenseNumber: event.target.value,
                              })
                            }
                            placeholder="Enter full license number"
                            value={editDraft.medicalLicenseNumber}
                          />
                        )}
                      </ProfileEditRow>
                    )}
                  </div>
                ) : (
                  <div className="mt-[11px]">
                    {account.gender && (
                      <ProfileDetail
                        label="Gender"
                        value={
                          account.gender.charAt(0).toUpperCase() +
                          account.gender.slice(1)
                        }
                      />
                    )}
                    {account.phoneNumber?.trim() && (
                      <ProfileDetail
                        label="Phone"
                        value={account.phoneNumber}
                      />
                    )}
                    {account.identityDocumentNumber?.trim() && (
                      <div className="flex items-center justify-between gap-3 border-t border-[#e5dfdb] py-[11px] text-[14px] sm:text-[15px]">
                        <span className="text-[#716a65]">
                          {account.identityDocumentType === "thai_national_id"
                            ? "Thai national ID"
                            : "Passport"}
                        </span>
                        <span className="flex items-center gap-3">
                          <span className="font-medium text-[#211b17]">
                            {account.identityDocumentNumber}
                          </span>
                          <button
                            className="text-[12px] font-semibold text-[#d94b00]"
                            onClick={() => beginProfileEdit("identity")}
                            type="button"
                          >
                            Replace
                          </button>
                        </span>
                      </div>
                    )}
                    {account.currentRole === "doctor" &&
                      account.medicalLicenseNumber?.trim() && (
                        <div className="flex items-center justify-between gap-3 border-t border-[#e5dfdb] py-[11px] text-[14px] sm:text-[15px]">
                          <span className="text-[#716a65]">
                            Medical license no.
                          </span>
                          <span className="flex items-center gap-3">
                            <span className="font-medium text-[#211b17]">
                              {account.medicalLicenseNumber}
                            </span>
                            <button
                              className="text-[12px] font-semibold text-[#d94b00]"
                              onClick={() => beginProfileEdit("license")}
                              type="button"
                            >
                              Replace
                            </button>
                          </span>
                        </div>
                      )}
                  </div>
                )}
                <p className="mt-[7px] text-[12px] leading-[1.45] text-[#918982]">
                  These details are the same at all your hospitals.
                </p>
                {profileSuccess && (
                  <p
                    className="mt-2 text-[13px] text-[#276749]"
                    role="status"
                  >
                    {profileSuccess}
                  </p>
                )}
                {profileError && (
                  <div className="mt-2">
                    <p
                      className="text-[13px] leading-[1.45] text-[#b42318]"
                      role="alert"
                    >
                      {profileError}
                    </p>
                    {profileRetryable && (
                      <button
                        className="mt-1 text-[13px] font-semibold text-[#d94b00] underline"
                        disabled={isSavingProfile}
                        onClick={() => void saveProfile()}
                        type="button"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                )}
              </section>

              <section
                aria-labelledby="hospital-roles-heading"
                className="mt-[27px]"
              >
                <h2
                  className="mb-[11px] text-[12px] font-bold uppercase tracking-[0.1em] text-[#827a74]"
                  id="hospital-roles-heading"
                >
                  Hospitals &amp; roles
                </h2>
                <div className="grid gap-[11px] md:grid-cols-2 md:gap-[14px]">
                  {account.hospitals.map((hospital: MyAccountHospital) => (
                    <HospitalCard
                      email={hospital.email}
                      emailDraft={
                        emailEditHospitalId === hospital.hospitalId
                          ? emailDraft
                          : ""
                      }
                      emailError={
                        emailEditHospitalId === hospital.hospitalId
                          ? emailError
                          : ""
                      }
                      emailNotice={
                        emailEditHospitalId === hospital.hospitalId
                          ? emailNotice
                          : ""
                      }
                      emailRetryable={
                        emailEditHospitalId === hospital.hospitalId &&
                        emailRetryable
                      }
                      isCurrent={
                        account.currentHospital?.hospitalId ===
                        hospital.hospitalId
                      }
                      isEditingEmail={
                        emailEditHospitalId === hospital.hospitalId
                      }
                      isSavingEmail={isSavingEmail}
                      key={hospital.hospitalId}
                      name={hospital.hospitalName}
                      onCancelEmail={cancelEmailEdit}
                      onEmailChange={(value) => {
                        setEmailDraft(value);
                        setEmailError("");
                        setEmailRetryable(false);
                      }}
                      onEmailSubmit={(event) =>
                        void submitEmailChange(hospital.hospitalId, event)
                      }
                      onStartEmailChange={() =>
                        beginEmailEdit(hospital.hospitalId)
                      }
                      roles={(hospital.roles ?? []).map(getClinicalRoleLabel)}
                    />
                  ))}
                </div>
                <p className="mt-[11px] px-[2px] text-[12px] leading-[1.5] text-[#918982]">
                  Roles are given by your hospital admin. To join another
                  hospital, ask its admin for an invitation.
                </p>
              </section>

              <section
                aria-labelledby="my-tags-heading"
                className="mt-[20px] rounded-[19px] border border-[#e5dfdb] bg-white p-[16px] sm:p-[18px]"
              >
                <div className="flex items-center gap-[13px]">
                  <span className="flex size-[42px] shrink-0 items-center justify-center rounded-[13px] bg-[#fde9e1] text-[#d94b00]">
                    <ClinicalIcon className="size-[18px]" name="tag" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2
                      className="text-[15px] font-semibold text-[#211b17]"
                      id="my-tags-heading"
                    >
                      My tags
                    </h2>
                    <p className="mt-[2px] text-[12px] text-[#716a65]">
                      Personal tags for organizing patient records
                    </p>
                  </div>
                  <span className="shrink-0 text-[12px] font-medium text-[#716a65]">
                    {CLINICAL_SETTINGS_TAGS.length} tags
                  </span>
                </div>
                <ul className="mt-[13px] flex flex-wrap gap-[6px]">
                  {CLINICAL_SETTINGS_TAGS.map((tag) => (
                    <li
                      className="rounded-full bg-[#fde9e1] px-[10px] py-[5px] text-[11px] font-semibold text-[#c44700]"
                      key={tag}
                    >
                      {tag}
                    </li>
                  ))}
                </ul>
              </section>
            </>
          ) : null}
        </div>
      </main>

      <ClinicalBottomNavigation active="settings" />
    </div>
  );
}
