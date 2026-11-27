import { BadRequestException } from '@nestjs/common';

export function isValidThaiNationalId(value: string): boolean {
  if (!/^\d{13}$/.test(value)) return false;
  const sum = [...value.slice(0, 12)].reduce(
    (total, digit, index) => total + Number(digit) * (13 - index),
    0,
  );
  return (11 - (sum % 11)) % 10 === Number(value[12]);
}

export function validateIdentityDocument(type: string, value: string): void {
  if (type === 'thai_national_id' && !isValidThaiNationalId(value)) {
    throw new BadRequestException('Thai national ID is invalid');
  }
  if (
    type === 'passport' &&
    !/^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{6,20}$/.test(value)
  ) {
    throw new BadRequestException('Passport number is invalid');
  }
}

export function normalizeMedicalLicense(value: string): string {
  const normalized = value.trim().toUpperCase();
  if (!/^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{2,30}$/.test(normalized)) {
    throw new BadRequestException('Medical license number is invalid');
  }
  return normalized;
}

export function normalizePhone(
  value: string | null | undefined,
): string | null {
  if (!value?.trim()) return null;
  const compact = value.trim().replace(/[\s()-]/g, '');
  const normalized = compact.startsWith('+')
    ? compact
    : compact.startsWith('0')
      ? `+66${compact.slice(1)}`
      : compact.startsWith('66')
        ? `+${compact}`
        : `+66${compact}`;
  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
    throw new BadRequestException('Phone number is invalid');
  }
  return normalized;
}
