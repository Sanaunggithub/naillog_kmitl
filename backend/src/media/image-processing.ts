import { UnsupportedMediaTypeException } from '@nestjs/common';
import sharp from 'sharp';

export function autoOrientImage(buffer: Buffer): sharp.Sharp {
  return sharp(buffer).rotate();
}

export interface SupportedImage {
  extension: 'jpg' | 'png' | 'heic';
  contentType: 'image/jpeg' | 'image/png' | 'image/heic';
}

export function detectImageType(buffer: Buffer): SupportedImage | null {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { extension: 'jpg', contentType: 'image/jpeg' };
  }
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  ) {
    return { extension: 'png', contentType: 'image/png' };
  }
  if (buffer.length >= 16 && buffer.toString('ascii', 4, 8) === 'ftyp') {
    const brands = [
      buffer.toString('ascii', 8, 12),
      ...Array.from(
        { length: Math.floor((Math.min(buffer.length, 64) - 16) / 4) },
        (_, index) => buffer.toString('ascii', 16 + index * 4, 20 + index * 4),
      ),
    ];
    if (
      brands.some((brand) => ['heic', 'heix', 'hevc', 'hevx'].includes(brand))
    ) {
      return { extension: 'heic', contentType: 'image/heic' };
    }
  }
  return null;
}

export async function imageDetails(
  buffer: Buffer,
  image: SupportedImage,
): Promise<{
  width: number | null;
  height: number | null;
  thumbnail: Buffer | null;
}> {
  let metadata: sharp.Metadata | undefined;
  try {
    metadata = await sharp(buffer).metadata();
  } catch {
    if (image.extension !== 'heic') {
      throw new UnsupportedMediaTypeException(
        'The uploaded image could not be decoded',
      );
    }
  }
  if (metadata) {
    try {
      const thumbnail = await autoOrientImage(buffer)
        .resize({
          width: 400,
          height: 400,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .jpeg()
        .toBuffer();
      return {
        width: metadata.width ?? null,
        height: metadata.height ?? null,
        thumbnail,
      };
    } catch {
      if (image.extension !== 'heic') {
        throw new UnsupportedMediaTypeException(
          'The uploaded image could not be decoded',
        );
      }
    }
  }
  return {
    width: metadata?.width ?? null,
    height: metadata?.height ?? null,
    thumbnail: null,
  };
}

export interface PixelCrop {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Stored crop settings come in two shapes:
 * - the clinical app's editor: `{ version: 1, crop: { x, y, width, height } | null, ... }`
 *   with fractions (0–1) of the photo after rotation;
 * - legacy/integration callers: `{ x, y, width, height }` in whole pixels.
 * Returns `none` when there is nothing to crop and `invalid` when unusable.
 */
export type PhotoCrop =
  | { kind: 'none' }
  | { kind: 'invalid' }
  | { kind: 'fraction'; x: number; y: number; width: number; height: number }
  | { kind: 'pixels'; crop: PixelCrop };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readPhotoCrop(cropSettings: unknown): PhotoCrop {
  if (cropSettings === null || cropSettings === undefined) {
    return { kind: 'none' };
  }
  if (!isRecord(cropSettings)) return { kind: 'invalid' };

  if ('crop' in cropSettings) {
    const crop = cropSettings.crop;
    if (crop === null) return { kind: 'none' };
    if (!isRecord(crop)) return { kind: 'invalid' };
    const { x, y, width, height } = crop;
    if (
      typeof x !== 'number' ||
      typeof y !== 'number' ||
      typeof width !== 'number' ||
      typeof height !== 'number' ||
      ![x, y, width, height].every(Number.isFinite) ||
      x < 0 ||
      y < 0 ||
      width <= 0 ||
      height <= 0 ||
      x + width > 1 + 1e-6 ||
      y + height > 1 + 1e-6
    ) {
      return { kind: 'invalid' };
    }
    return { kind: 'fraction', x, y, width, height };
  }

  const { x, y, width, height } = cropSettings;
  if (
    ![x, y, width, height].every(
      (value) => typeof value === 'number' && Number.isSafeInteger(value),
    ) ||
    (x as number) < 0 ||
    (y as number) < 0 ||
    (width as number) < 1 ||
    (height as number) < 1
  ) {
    return { kind: 'invalid' };
  }
  return {
    kind: 'pixels',
    crop: {
      left: x as number,
      top: y as number,
      width: width as number,
      height: height as number,
    },
  };
}

export function hasPhotoEdits(
  rotationDegrees: number,
  cropSettings: unknown,
): boolean {
  return (
    ((rotationDegrees % 360) + 360) % 360 !== 0 ||
    readPhotoCrop(cropSettings).kind !== 'none'
  );
}

/**
 * Applies EXIF orientation, then the user's rotation, then the crop, matching
 * the clinical editor (the browser shows photos EXIF-oriented). Returns null
 * when the crop is unusable or falls outside the image; throws when the image
 * cannot be decoded.
 */
export async function applyPhotoEdits(
  buffer: Buffer,
  rotationDegrees: number,
  cropSettings: unknown,
): Promise<Buffer | null> {
  const crop = readPhotoCrop(cropSettings);
  if (crop.kind === 'invalid') return null;

  let edited = await autoOrientImage(buffer).toBuffer();
  if (((rotationDegrees % 360) + 360) % 360 !== 0) {
    edited = await sharp(edited).rotate(rotationDegrees).toBuffer();
  }
  if (crop.kind === 'none') return edited;

  const metadata = await sharp(edited).metadata();
  if (!metadata.width || !metadata.height) return null;
  let region: PixelCrop;
  if (crop.kind === 'fraction') {
    const left = Math.min(
      metadata.width - 1,
      Math.max(0, Math.round(crop.x * metadata.width)),
    );
    const top = Math.min(
      metadata.height - 1,
      Math.max(0, Math.round(crop.y * metadata.height)),
    );
    region = {
      left,
      top,
      width: Math.max(
        1,
        Math.min(
          metadata.width - left,
          Math.round(crop.width * metadata.width),
        ),
      ),
      height: Math.max(
        1,
        Math.min(
          metadata.height - top,
          Math.round(crop.height * metadata.height),
        ),
      ),
    };
  } else {
    region = crop.crop;
    if (
      region.left + region.width > metadata.width ||
      region.top + region.height > metadata.height
    ) {
      return null;
    }
  }
  return sharp(edited).extract(region).toBuffer();
}

/**
 * Builds the stored display copy of an edited photo (the original is kept
 * unchanged) and its thumbnail. Returns null when there are no edits or the
 * image cannot be processed (e.g. HEIC without decoder support), in which case
 * callers fall back to the original and its thumbnail.
 */
export async function renderDisplayImage(
  buffer: Buffer,
  image: SupportedImage,
  rotationDegrees: number,
  cropSettings: unknown,
): Promise<{
  buffer: Buffer;
  extension: 'jpg' | 'png';
  contentType: 'image/jpeg' | 'image/png';
  thumbnail: Buffer;
} | null> {
  if (!hasPhotoEdits(rotationDegrees, cropSettings)) return null;
  try {
    const edited = await applyPhotoEdits(buffer, rotationDegrees, cropSettings);
    if (!edited) return null;
    const asPng = image.extension === 'png';
    const display = asPng
      ? await sharp(edited).png().toBuffer()
      : await sharp(edited).jpeg({ quality: 92 }).toBuffer();
    const thumbnail = await sharp(edited)
      .resize({
        width: 400,
        height: 400,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg()
      .toBuffer();
    return {
      buffer: display,
      extension: asPng ? 'png' : 'jpg',
      contentType: asPng ? 'image/png' : 'image/jpeg',
      thumbnail,
    };
  } catch {
    return null;
  }
}
