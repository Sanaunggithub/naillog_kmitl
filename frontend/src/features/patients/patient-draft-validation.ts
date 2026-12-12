import type { PatientDraft } from "@/features/patients/components/PatientCreationProvider";
import {
  NATIONALITY_ERROR,
  NATIONALITY_HINT,
  toNationalityCode,
} from "@/features/patients/data/nationalities";

export { NATIONALITY_ERROR, NATIONALITY_HINT, toNationalityCode };

/**
 * Mirrors backend/src/patients/dto/create-patient.dto.ts and update-patient.dto.ts
 * so errors show before saving.
 */
const HN_PATTERN = /^[A-Za-z0-9-]{1,20}$/;
const NAME_PATTERN = /^[\p{Script=Thai}\p{Script=Latin}\p{M} .'-]+$/u;
const PHONE_PATTERN = /^\+?[0-9() .-]{6,32}$/;
const NAME_MAX_LENGTH = 60;
const HN_ERROR =
  "Use up to 20 English letters, numbers or hyphens, with no spaces (for example HN-000123).";
const PHONE_ERROR = "Enter a phone number using digits, spaces or hyphens.";

/** With allowEmpty, a blank HN means "assign one automatically" (new patients only). */
export function hospitalNumberError(
  value: string,
  { allowEmpty = false }: { allowEmpty?: boolean } = {},
): string | undefined {
  const hospitalNumber = value.trim();
  if (!hospitalNumber) return allowEmpty ? undefined : "Enter the patient ID (HN).";
  if (!HN_PATTERN.test(hospitalNumber)) return HN_ERROR;
  return undefined;
}

export function phoneError(value: string): string | undefined {
  const phone = value.trim();
  if (phone && !PHONE_PATTERN.test(phone)) return PHONE_ERROR;
  return undefined;
}

export type PatientDraftField =
  | "hospitalNumber"
  | "firstName"
  | "lastName"
  | "nationality"
  | "phone";

export type PatientDraftErrors = Partial<Record<PatientDraftField, string>>;

export function nameError(value: string, label: string): string | undefined {
  const name = value.trim();
  if (!name) return `Enter the patient's ${label}.`;
  if (name.length > NAME_MAX_LENGTH) {
    return `${label[0].toUpperCase()}${label.slice(1)} must be ${NAME_MAX_LENGTH} characters or fewer.`;
  }
  if (!NAME_PATTERN.test(name)) {
    return "Use Thai or English letters, spaces, dots, apostrophes or hyphens only.";
  }
  return undefined;
}

export function validatePatientDraft(draft: PatientDraft): PatientDraftErrors {
  const errors: PatientDraftErrors = {};

  const hospitalNumber = hospitalNumberError(draft.hospitalNumber, { allowEmpty: true });
  if (hospitalNumber) errors.hospitalNumber = hospitalNumber;

  const firstName = nameError(draft.firstName, "first name");
  if (firstName) errors.firstName = firstName;
  const lastName = nameError(draft.lastName, "last name");
  if (lastName) errors.lastName = lastName;

  if (toNationalityCode(draft.nationality) === undefined) {
    errors.nationality = NATIONALITY_ERROR;
  }

  const phone = phoneError(draft.phone);
  if (phone) errors.phone = phone;

  return errors;
}

export function hasPatientDraftErrors(errors: PatientDraftErrors): boolean {
  return Object.keys(errors).length > 0;
}

/**
 * The HN to send when creating the patient. An unchanged automatic HN (the
 * next-HN preview) is left out so the server allocates the number under its
 * per-hospital lock; another user may have taken the previewed one (BR-12).
 */
export function patientHnToSend(
  draft: Pick<PatientDraft, "hospitalNumber" | "autoHospitalNumber">,
): string | undefined {
  const hn = draft.hospitalNumber.trim();
  return hn && hn !== draft.autoHospitalNumber ? hn : undefined;
}
