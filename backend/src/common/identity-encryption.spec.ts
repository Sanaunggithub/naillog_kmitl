import {
  decryptIdentityDocument,
  encryptIdentityDocument,
} from './identity-encryption';

const SECRET = 'identity-encryption-test-secret-at-least-thirty-two-characters';

describe('identity document encryption', () => {
  it('encrypts reversibly with authenticated encryption and a fresh nonce', () => {
    const first = encryptIdentityDocument('1234567890123', SECRET);
    const second = encryptIdentityDocument('1234567890123', SECRET);

    expect(first).not.toEqual(second);
    expect(decryptIdentityDocument(first, SECRET)).toBe('1234567890123');
  });

  it('rejects tampering and incorrect keys', () => {
    const encrypted = encryptIdentityDocument('passport123', SECRET);
    encrypted[encrypted.length - 1] ^= 1;
    expect(() => decryptIdentityDocument(encrypted, SECRET)).toThrow();
    expect(() =>
      decryptIdentityDocument(
        encryptIdentityDocument('passport123', SECRET),
        'different-key-that-is-at-least-thirty-two-characters',
      ),
    ).toThrow();
  });
});
