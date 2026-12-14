import {
  detectImageType,
  hasPhotoEdits,
  imageDetails,
  renderDisplayImage,
} from '../src/media/image-processing';

export type Candidate =
  | {
      kind: 'clinical';
      id: string;
      hospitalId: string;
      patientId: string;
      original: string;
      thumbnail: string | null;
      display: string | null;
      rotation: number;
      crop: unknown;
    }
  | {
      kind: 'profile';
      id: string;
      hospitalId: string;
      patientId: string;
      original: string;
    };

export interface RegenerationDependencies {
  // Null only for a known missing-object error; other failures must throw.
  readOriginal(key: string): Promise<Buffer | null>;
  thumbnailExists(key: string): Promise<boolean>;
  // Recheck the row and collisions while holding its lock through the write.
  withValidatedTarget(
    candidate: Candidate,
    target: string,
    write: () => Promise<void>,
  ): Promise<void>;
  writeThumbnail(key: string, thumbnail: Buffer): Promise<void>;
}

export function targetKey(candidate: Candidate): string | null {
  if (candidate.kind === 'profile') {
    const extensionIndex = candidate.original.lastIndexOf('.');
    if (extensionIndex <= candidate.original.lastIndexOf('/')) {
      throw new Error('Invalid profile key');
    }
    return `${candidate.original.slice(0, extensionIndex)}.thumbnail.jpg`;
  }
  if (!candidate.thumbnail) return null;
  if (
    candidate.thumbnail === candidate.original ||
    candidate.thumbnail === candidate.display
  ) {
    throw new Error('Invalid clinical key');
  }
  return candidate.thumbnail;
}

export type RegenerationOutcome =
  | 'skipped'
  | 'missingThumbnail'
  | 'missingOriginal'
  | 'regenerated'
  | 'wouldRegenerate';

export interface RegenerationCounts {
  examined: number;
  regenerated: number;
  wouldRegenerate: number;
  skipped: number;
  missingThumbnail: number;
  missingOriginal: number;
  failed: number;
}

export async function regenerateCandidate(
  candidate: Candidate,
  dependencies: RegenerationDependencies,
  dryRun: boolean,
): Promise<RegenerationOutcome> {
  const target = targetKey(candidate);
  if (!target) return 'skipped';
  if (!(await dependencies.thumbnailExists(target))) return 'missingThumbnail';
  const original = await dependencies.readOriginal(candidate.original);
  if (!original) return 'missingOriginal';
  const image = detectImageType(original);
  if (!image) throw new Error('Unsupported original');

  let thumbnail: Buffer | null;
  if (
    candidate.kind === 'clinical' &&
    hasPhotoEdits(candidate.rotation, candidate.crop)
  ) {
    const display = await renderDisplayImage(
      original,
      image,
      candidate.rotation,
      candidate.crop,
    );
    thumbnail = display?.thumbnail ?? null;
  } else {
    thumbnail = (await imageDetails(original, image)).thumbnail;
  }
  if (!thumbnail) throw new Error('Thumbnail could not be rendered');
  await dependencies.withValidatedTarget(candidate, target, async () => {
    if (!dryRun) await dependencies.writeThumbnail(target, thumbnail);
  });
  return dryRun ? 'wouldRegenerate' : 'regenerated';
}

export function parseArgs(args: string[]): {
  dryRun: boolean;
  limit: number | null;
} {
  let dryRun = false;
  let limit: number | null = null;
  for (let index = 0; index < args.length; index++) {
    if (args[index] === '--dry-run' && !dryRun) {
      dryRun = true;
    } else if (args[index] === '--limit' && limit === null) {
      const value = args[++index];
      if (
        !value ||
        !/^[1-9]\d*$/.test(value) ||
        !Number.isSafeInteger(Number(value))
      ) {
        throw new Error('Invalid --limit');
      }
      limit = Number(value);
    } else {
      throw new Error('Invalid arguments');
    }
  }
  return { dryRun, limit };
}

export async function runRegeneration(
  options: { dryRun: boolean; limit: number | null },
  deps: RegenerationDependencies,
  list: (
    kind: Candidate['kind'],
    cursor: string | undefined,
    take: number,
  ) => Promise<string[]>,
  load: (kind: Candidate['kind'], id: string) => Promise<Candidate | null>,
): Promise<RegenerationCounts> {
  const counts: RegenerationCounts = {
    examined: 0,
    regenerated: 0,
    wouldRegenerate: 0,
    skipped: 0,
    missingThumbnail: 0,
    missingOriginal: 0,
    failed: 0,
  };
  for (const kind of ['clinical', 'profile'] as const) {
    let cursor: string | undefined;
    while (options.limit === null || counts.examined < options.limit) {
      const take = Math.min(
        100,
        options.limit === null ? 100 : options.limit - counts.examined,
      );
      const ids = await list(kind, cursor, take);
      if (!ids.length) break;
      for (const id of ids) {
        counts.examined++;
        try {
          const candidate = await load(kind, id);
          if (!candidate) throw new Error('Photo changed');
          counts[await regenerateCandidate(candidate, deps, options.dryRun)]++;
        } catch {
          counts.failed++;
        }
      }
      cursor = ids[ids.length - 1];
    }
  }
  return counts;
}
