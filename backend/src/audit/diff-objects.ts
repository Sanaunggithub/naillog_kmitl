import { isDeepStrictEqual } from 'node:util';
import type { Prisma } from '@prisma/client';

export interface DiffOptions {
  redact?: readonly string[];
}

export type ObjectDiff = Record<
  string,
  {
    old: Prisma.InputJsonValue | null;
    new: Prisma.InputJsonValue | null;
  }
>;

const ALWAYS_REDACTED = new Set([
  'password',
  'passwordhash',
  'nationalid',
  'national_id',
  'signature',
  'signaturedata',
  'signature_data',
]);

export function diffObjects(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  options: DiffOptions = {},
): ObjectDiff {
  const customRedactions = new Set(
    (options.redact ?? []).map((field) => field.toLowerCase()),
  );
  const fields = new Set([...Object.keys(before), ...Object.keys(after)]);
  const diff: ObjectDiff = {};

  for (const field of fields) {
    const hasBefore = Object.hasOwn(before, field);
    const hasAfter = Object.hasOwn(after, field);
    if (
      hasBefore === hasAfter &&
      isDeepStrictEqual(before[field], after[field])
    ) {
      continue;
    }

    const redact = shouldRedact(field, customRedactions);
    diff[field] = {
      old: hasBefore ? redactValue(before[field], redact) : null,
      new: hasAfter ? redactValue(after[field], redact) : null,
    };
  }

  return diff;
}

function shouldRedact(field: string, customRedactions: Set<string>): boolean {
  const normalized = field.toLowerCase();
  return (
    ALWAYS_REDACTED.has(normalized) ||
    customRedactions.has(normalized) ||
    /password|token|secret|signature|national.?id|hash/.test(normalized)
  );
}

function redactValue(
  value: unknown,
  redactField: boolean,
): Prisma.InputJsonValue | null {
  if (redactField) return '[redacted]';
  if (value === undefined || value === null) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint') return value.toString();
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, false));
  }
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([field, nestedValue]) => [
        field,
        redactValue(nestedValue, shouldRedact(field, new Set())),
      ]),
    );
  }
  return JSON.stringify(value) ?? null;
}
