import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from 'node:crypto';

const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

export function encryptIdentityDocument(
  value: string,
  key: string,
): Uint8Array<ArrayBuffer> {
  const encryptionKey = deriveEncryptionKey(key);
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey, iv);
  const ciphertext = Buffer.concat([
    cipher.update(value.trim(), 'utf8'),
    cipher.final(),
  ]);
  return Uint8Array.from(Buffer.concat([iv, cipher.getAuthTag(), ciphertext]));
}

export function decryptIdentityDocument(
  encrypted: Uint8Array,
  key: string,
): string {
  const payload = Buffer.from(encrypted);
  if (payload.length < IV_LENGTH + AUTH_TAG_LENGTH) {
    throw new Error('Encrypted identity document is invalid');
  }
  const iv = payload.subarray(0, IV_LENGTH);
  const authTag = payload.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
  const ciphertext = payload.subarray(IV_LENGTH + AUTH_TAG_LENGTH);
  const decipher = createDecipheriv(
    'aes-256-gcm',
    deriveEncryptionKey(key),
    iv,
  );
  decipher.setAuthTag(authTag);
  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString('utf8');
}

function deriveEncryptionKey(secret: string): Buffer {
  if (secret.length < 32) {
    throw new Error(
      'Identity encryption secret must be at least 32 characters',
    );
  }
  return createHmac('sha256', secret)
    .update('naillog:identity-document-encryption:v1')
    .digest();
}
