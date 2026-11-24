import { createHmac } from 'node:crypto';

export function hashIdentityDocument(value: string, key: string): string {
  return createHmac('sha256', key)
    .update(value.trim().toUpperCase())
    .digest('hex');
}
