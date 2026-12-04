import { UnsupportedMediaTypeException } from '@nestjs/common';
import sharp from 'sharp';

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
      const thumbnail = await sharp(buffer)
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
