import sharp from 'sharp';
import {
  Candidate,
  parseArgs,
  regenerateCandidate,
  RegenerationDependencies,
  runRegeneration,
  targetKey,
} from '../../scripts/regenerate-thumbnails-core';

const hospitalId = '11111111-1111-4111-8111-111111111111';
const patientId = '22222222-2222-4222-8222-222222222222';
const id = '33333333-3333-4333-8333-333333333333';
const base = `hospitals/${hospitalId}/patients/${patientId}`;
const clinical: Candidate = {
  kind: 'clinical',
  id,
  hospitalId,
  patientId,
  original: `${base}/photos/${id}/original.png`,
  display: `${base}/photos/${id}/display.png`,
  thumbnail: `${base}/photos/${id}/thumbnail.jpg`,
  rotation: 90,
  crop: null,
};
const profile: Candidate = {
  kind: 'profile',
  id,
  hospitalId,
  patientId,
  original: `${base}/profile/${id}.png`,
};

describe('thumbnail regeneration', () => {
  let original: Buffer;
  let deps: jest.Mocked<RegenerationDependencies>;

  beforeAll(async () => {
    original = await sharp({
      create: { width: 40, height: 20, channels: 3, background: 'red' },
    })
      .png()
      .toBuffer();
  });
  beforeEach(() => {
    deps = {
      readOriginal: jest.fn().mockResolvedValue(original),
      thumbnailExists: jest.fn().mockResolvedValue(true),
      withValidatedTarget: jest
        .fn()
        .mockImplementation(
          (
            _candidate: Candidate,
            _target: string,
            write: () => Promise<void>,
          ) => write(),
        ),
      writeThumbnail: jest.fn().mockResolvedValue(undefined),
    };
  });

  it('derives profile keys exactly and rejects wrong or colliding keys', () => {
    expect(targetKey(profile)).toBe(`${base}/profile/${id}.thumbnail.jpg`);
    expect(() =>
      targetKey({
        ...clinical,
        thumbnail: clinical.kind === 'clinical' ? clinical.original : '',
      }),
    ).toThrow();
    expect(targetKey({ ...profile, original: 'legacy/elsewhere.png' })).toBe(
      'legacy/elsewhere.thumbnail.jpg',
    );
    expect(() =>
      targetKey({ ...profile, original: 'legacy/no-extension' }),
    ).toThrow();
    expect(
      targetKey({
        ...clinical,
        original: 'legacy/original.png',
        thumbnail: 'legacy/thumb.jpg',
      }),
    ).toBe('legacy/thumb.jpg');
    expect(targetKey({ ...clinical, thumbnail: null })).toBeNull();
  });

  it('renders the rotated thumbnail rather than the unedited original', async () => {
    await regenerateCandidate(clinical, deps, false);
    const [key, buffer] = deps.writeThumbnail.mock.calls[0];
    expect(key).toBe(`${base}/photos/${id}/thumbnail.jpg`);
    const metadata = await sharp(buffer).metadata();
    expect([metadata.width, metadata.height]).toEqual([20, 40]);
  });

  it('applies the stored crop to the regenerated thumbnail', async () => {
    await regenerateCandidate(
      { ...clinical, rotation: 0, crop: { x: 0, y: 0, width: 10, height: 15 } },
      deps,
      false,
    );
    const metadata = await sharp(
      deps.writeThumbnail.mock.calls[0][1],
    ).metadata();
    expect([metadata.width, metadata.height]).toEqual([10, 15]);
  });

  it('validates but never writes in dry-run', async () => {
    expect(await regenerateCandidate(profile, deps, true)).toBe(
      'wouldRegenerate',
    );
    expect(deps.withValidatedTarget.mock.calls).toHaveLength(1);
    expect(deps.writeThumbnail.mock.calls).toHaveLength(0);
  });

  it('does not fall back to unedited output when edits are invalid', async () => {
    await expect(
      regenerateCandidate({ ...clinical, crop: { x: -1 } }, deps, false),
    ).rejects.toThrow();
    expect(deps.writeThumbnail.mock.calls).toHaveLength(0);
  });

  it('skips a missing original without writing', async () => {
    deps.readOriginal.mockResolvedValueOnce(null);
    expect(await regenerateCandidate(profile, deps, false)).toBe(
      'missingOriginal',
    );
    expect(deps.writeThumbnail.mock.calls).toHaveLength(0);
  });

  it('skips a missing thumbnail (profile or clinical) without reading or writing', async () => {
    deps.thumbnailExists.mockResolvedValue(false);
    expect(await regenerateCandidate(profile, deps, false)).toBe(
      'missingThumbnail',
    );
    expect(await regenerateCandidate(clinical, deps, false)).toBe(
      'missingThumbnail',
    );
    expect(deps.readOriginal.mock.calls).toHaveLength(0);
    expect(deps.writeThumbnail.mock.calls).toHaveLength(0);
  });

  it('checks existence of the derived key even without stored dimensions', async () => {
    await regenerateCandidate(profile, deps, true);
    expect(deps.thumbnailExists.mock.calls[0][0]).toBe(
      `${base}/profile/${id}.thumbnail.jpg`,
    );
  });

  it('propagates storage failures and counts them separately', async () => {
    deps.readOriginal.mockRejectedValueOnce(new Error('storage down'));
    await expect(regenerateCandidate(profile, deps, false)).rejects.toThrow();
    deps.thumbnailExists.mockRejectedValueOnce(new Error('storage down'));
    await expect(regenerateCandidate(profile, deps, false)).rejects.toThrow();
    expect(deps.writeThumbnail.mock.calls).toHaveLength(0);
  });

  it('counts missing originals, missing thumbnails, skips and failures', async () => {
    const list = jest.fn((kind: Candidate['kind'], cursor?: string) =>
      Promise.resolve(
        cursor
          ? []
          : kind === 'clinical'
            ? ['ok', 'noOriginal', 'noThumb']
            : ['boom', 'none'],
      ),
    );
    const load = jest.fn(
      (kind: Candidate['kind'], key: string): Promise<Candidate> =>
        Promise.resolve(
          key === 'none'
            ? { ...clinical, thumbnail: null }
            : kind === 'clinical'
              ? clinical
              : profile,
        ),
    );
    let reads = 0;
    deps.readOriginal.mockImplementation(() => {
      reads++;
      if (reads === 2) return Promise.resolve(null);
      if (reads === 3) return Promise.reject(new Error('storage down'));
      return Promise.resolve(original);
    });
    let stats = 0;
    deps.thumbnailExists.mockImplementation(() => {
      stats++;
      return Promise.resolve(stats !== 3);
    });
    const counts = await runRegeneration(
      { dryRun: false, limit: null },
      deps,
      list,
      load,
    );
    expect(counts).toEqual({
      examined: 5,
      regenerated: 1,
      wouldRegenerate: 0,
      skipped: 1,
      missingThumbnail: 1,
      missingOriginal: 1,
      failed: 1,
    });
  });

  it('does not write for failed collision/concurrency checks', async () => {
    deps.withValidatedTarget.mockRejectedValueOnce(
      new Error('changed or collision'),
    );
    await expect(regenerateCandidate(profile, deps, false)).rejects.toThrow();
    expect(deps.writeThumbnail.mock.calls).toHaveLength(0);
  });

  it('never writes when the thumbnail key points at an original', async () => {
    await expect(
      regenerateCandidate(
        { ...clinical, thumbnail: clinical.original },
        deps,
        false,
      ),
    ).rejects.toThrow();
    expect(deps.readOriginal.mock.calls).toHaveLength(0);
    expect(deps.writeThumbnail.mock.calls).toHaveLength(0);
  });

  it('validates command options', () => {
    expect(parseArgs(['--dry-run', '--limit', '3'])).toEqual({
      dryRun: true,
      limit: 3,
    });
    for (const args of [
      ['--limit', '0'],
      ['--limit'],
      ['--limit', '1.5'],
      ['--dry-run', '--dry-run'],
      ['--unknown'],
    ]) {
      expect(() => parseArgs(args)).toThrow();
    }
  });

  it('honors a global row limit and safely regenerates on a second run', async () => {
    const list = jest.fn(
      (kind: Candidate['kind'], cursor: string | undefined, take: number) =>
        Promise.resolve(
          cursor
            ? []
            : (kind === 'clinical' ? ['one', 'two'] : ['three']).slice(0, take),
        ),
    );
    const load = jest.fn().mockResolvedValue(clinical);
    const options = { dryRun: false, limit: 1 };
    const first = await runRegeneration(options, deps, list, load);
    const second = await runRegeneration(options, deps, list, load);
    expect(first).toEqual({
      examined: 1,
      regenerated: 1,
      wouldRegenerate: 0,
      skipped: 0,
      missingThumbnail: 0,
      missingOriginal: 0,
      failed: 0,
    });
    expect(second).toEqual(first);
    expect(list).toHaveBeenCalledTimes(2);
    expect(deps.writeThumbnail.mock.calls).toHaveLength(2);
    expect(deps.writeThumbnail.mock.calls[0][0]).toBe(
      deps.writeThumbnail.mock.calls[1][0],
    );
    expect(
      deps.writeThumbnail.mock.calls[0][1].equals(
        deps.writeThumbnail.mock.calls[1][1],
      ),
    ).toBe(true);
  });
});
