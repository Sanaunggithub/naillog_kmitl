import { diffObjects } from './diff-objects';

describe('diffObjects', () => {
  it('returns only changed fields and redacts sensitive values', () => {
    expect(
      diffObjects(
        {
          firstName: 'An',
          passwordHash: 'old-password-hash',
          nationalId: 'old-id',
          nationalIdHash: 'old-id-hash',
          refreshToken: 'old-token',
          api_secret: 'old-secret',
          signatureData: 'old-signature',
          unchanged: 'same',
        },
        {
          firstName: 'Ananda',
          passwordHash: 'new-password-hash',
          nationalId: 'new-id',
          nationalIdHash: 'new-id-hash',
          refreshToken: 'new-token',
          api_secret: 'new-secret',
          signatureData: 'new-signature',
          unchanged: 'same',
        },
      ),
    ).toEqual({
      firstName: { old: 'An', new: 'Ananda' },
      passwordHash: { old: '[redacted]', new: '[redacted]' },
      nationalId: { old: '[redacted]', new: '[redacted]' },
      nationalIdHash: { old: '[redacted]', new: '[redacted]' },
      refreshToken: { old: '[redacted]', new: '[redacted]' },
      api_secret: { old: '[redacted]', new: '[redacted]' },
      signatureData: { old: '[redacted]', new: '[redacted]' },
    });
  });

  it('supports additional redacted fields and nested sensitive values', () => {
    expect(
      diffObjects(
        { profile: { displayName: 'Old', resetToken: 'old-token' } },
        { profile: { displayName: 'New', resetToken: 'new-token' } },
        { redact: ['profile'] },
      ),
    ).toEqual({
      profile: { old: '[redacted]', new: '[redacted]' },
    });
    expect(
      diffObjects(
        { profile: { displayName: 'Old', resetToken: 'old-token' } },
        { profile: { displayName: 'New', resetToken: 'new-token' } },
      ),
    ).toEqual({
      profile: {
        old: { displayName: 'Old', resetToken: '[redacted]' },
        new: { displayName: 'New', resetToken: '[redacted]' },
      },
    });
  });
});
