import sharp from 'sharp';
import {
  applyPhotoEdits,
  hasPhotoEdits,
  imageDetails,
  readPhotoCrop,
  renderDisplayImage,
} from './image-processing';

const pngType = { extension: 'png', contentType: 'image/png' } as const;
const colors = {
  red: [255, 0, 0],
  green: [0, 255, 0],
  blue: [0, 0, 255],
  yellow: [255, 255, 0],
} as const;
type Color = keyof typeof colors;

async function markedImage(orientation?: number, scale = 1): Promise<Buffer> {
  const width = 80 * scale;
  const height = 40 * scale;
  const pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const color =
        y < height / 2
          ? x < width / 2
            ? colors.red
            : colors.green
          : x < width / 2
            ? colors.blue
            : colors.yellow;
      pixels.set(color, (y * width + x) * 3);
    }
  }
  const image = sharp(pixels, { raw: { width, height, channels: 3 } });
  if (orientation !== undefined) image.withMetadata({ orientation });
  return image.png().toBuffer();
}

async function expectCorners(buffer: Buffer, expected: Color[]) {
  const { data, info } = await sharp(buffer)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const points = [
    [0.2, 0.2],
    [0.8, 0.2],
    [0.2, 0.8],
    [0.8, 0.8],
  ];
  points.forEach(([x, y], index) => {
    const offset =
      (Math.floor(y * info.height) * info.width + Math.floor(x * info.width)) *
      info.channels;
    colors[expected[index]].forEach((value, channel) => {
      expect(Math.abs(data[offset + channel] - value)).toBeLessThan(30);
    });
  });
}

async function png(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: '#ff6600' },
  })
    .png()
    .toBuffer();
}

async function size(buffer: Buffer) {
  const { width, height } = await sharp(buffer).metadata();
  return { width, height };
}

describe('photo edits', () => {
  it('reads the clinical editor and pixel crop formats', () => {
    expect(readPhotoCrop(null)).toEqual({ kind: 'none' });
    expect(readPhotoCrop({ version: 1, rotation: 0, crop: null })).toEqual({
      kind: 'none',
    });
    expect(
      readPhotoCrop({ crop: { x: 0.25, y: 0, width: 0.5, height: 1 } }),
    ).toMatchObject({ kind: 'fraction', x: 0.25, width: 0.5 });
    expect(readPhotoCrop({ x: 2, y: 3, width: 20, height: 18 })).toEqual({
      kind: 'pixels',
      crop: { left: 2, top: 3, width: 20, height: 18 },
    });
    expect(
      readPhotoCrop({ crop: { x: 0.8, y: 0, width: 0.5, height: 1 } }).kind,
    ).toBe('invalid');
    expect(readPhotoCrop({ foo: 1 }).kind).toBe('invalid');
  });

  it('knows when a photo has edits', () => {
    expect(hasPhotoEdits(0, null)).toBe(false);
    expect(hasPhotoEdits(360, { crop: null })).toBe(false);
    expect(hasPhotoEdits(90, null)).toBe(true);
    expect(
      hasPhotoEdits(0, { crop: { x: 0, y: 0, width: 0.5, height: 0.5 } }),
    ).toBe(true);
  });

  it('rotates first, then crops by fractions of the rotated photo', async () => {
    const edited = await applyPhotoEdits(await png(400, 200), 90, {
      version: 1,
      crop: { x: 0, y: 0.25, width: 0.5, height: 0.5 },
    });
    // 400×200 rotated is 200×400; half of each side is 100×200.
    expect(await size(edited!)).toEqual({ width: 100, height: 200 });
  });

  it('crops by pixels and rejects crops outside the image', async () => {
    const image = await png(32, 24);
    expect(
      await size(
        (await applyPhotoEdits(image, 90, {
          x: 2,
          y: 3,
          width: 20,
          height: 18,
        }))!,
      ),
    ).toEqual({ width: 20, height: 18 });
    expect(
      await applyPhotoEdits(image, 0, { x: 30, y: 0, width: 10, height: 10 }),
    ).toBeNull();
  });

  it('renders a display copy and a thumbnail only when edited', async () => {
    const image = await png(1000, 800);
    expect(await renderDisplayImage(image, pngType, 0, null)).toBeNull();

    const display = await renderDisplayImage(image, pngType, 0, {
      crop: { x: 0.1, y: 0.1, width: 0.5, height: 0.25 },
    });
    expect(display?.contentType).toBe('image/png');
    expect(await size(display!.buffer)).toEqual({ width: 500, height: 200 });
    const thumbnail = await size(display!.thumbnail);
    expect(thumbnail.width).toBe(400);
    expect(thumbnail.height).toBe(160);
  });
});

describe('EXIF orientation of derived images (NFR-07)', () => {
  const cases: [number, Color[]][] = [
    [1, ['red', 'green', 'blue', 'yellow']],
    [2, ['green', 'red', 'yellow', 'blue']],
    [3, ['yellow', 'blue', 'green', 'red']],
    [4, ['blue', 'yellow', 'red', 'green']],
    [5, ['red', 'blue', 'green', 'yellow']],
    [6, ['blue', 'red', 'yellow', 'green']],
    [7, ['yellow', 'green', 'blue', 'red']],
    [8, ['green', 'yellow', 'red', 'blue']],
  ];

  it.each(cases)(
    'orients thumbnail EXIF %i and removes the tag',
    async (orientation, expected) => {
      const original = await markedImage(orientation);
      const uploadedBytes = Buffer.from(original);
      const { thumbnail } = await imageDetails(original, pngType);
      expect(thumbnail).not.toBeNull();
      const metadata = await sharp(thumbnail!).metadata();
      expect(metadata.orientation).toBeUndefined();
      expect({ width: metadata.width, height: metadata.height }).toEqual(
        orientation >= 5
          ? { width: 40, height: 80 }
          : { width: 80, height: 40 },
      );
      await expectCorners(thumbnail!, expected);
      expect(original.equals(uploadedBytes)).toBe(true);
    },
  );

  it('does not rotate an image without EXIF', async () => {
    const { thumbnail } = await imageDetails(await markedImage(), pngType);
    await expectCorners(thumbnail!, ['red', 'green', 'blue', 'yellow']);
    expect(await size(thumbnail!)).toEqual({ width: 80, height: 40 });
  });

  it.each([6, 8])(
    'auto-orients EXIF %i before downscaling a thumbnail',
    async (orientation) => {
      const { thumbnail } = await imageDetails(
        await markedImage(orientation, 10),
        pngType,
      );
      expect(await size(thumbnail!)).toEqual({ width: 200, height: 400 });
      await expectCorners(
        thumbnail!,
        orientation === 6
          ? ['blue', 'red', 'yellow', 'green']
          : ['green', 'yellow', 'red', 'blue'],
      );
      expect((await sharp(thumbnail!).metadata()).orientation).toBeUndefined();
    },
  );

  it('orients an EXIF-6 JPEG without modifying the uploaded bytes', async () => {
    const original = await sharp(await markedImage())
      .jpeg({ quality: 100 })
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const before = Buffer.from(original);
    const { thumbnail } = await imageDetails(original, {
      extension: 'jpg',
      contentType: 'image/jpeg',
    });
    expect(await size(thumbnail!)).toEqual({ width: 40, height: 80 });
    await expectCorners(thumbnail!, ['blue', 'red', 'yellow', 'green']);
    expect((await sharp(thumbnail!).metadata()).orientation).toBeUndefined();
    expect(original).toEqual(before);
  });

  it('applies user rotation and crop once after EXIF orientation', async () => {
    const original = await markedImage(6);
    const before = Buffer.from(original);
    const display = await renderDisplayImage(original, pngType, 90, null);
    expect(display).not.toBeNull();
    expect(await size(display!.buffer)).toEqual({ width: 80, height: 40 });
    await expectCorners(display!.buffer, ['yellow', 'blue', 'green', 'red']);
    await expectCorners(display!.thumbnail, ['yellow', 'blue', 'green', 'red']);
    expect(
      (await sharp(display!.thumbnail).metadata()).orientation,
    ).toBeUndefined();
    const cropped = await applyPhotoEdits(original, 90, {
      crop: { x: 0, y: 0, width: 0.5, height: 0.5 },
    });
    expect(await size(cropped!)).toEqual({ width: 40, height: 20 });
    await expectCorners(cropped!, ['yellow', 'yellow', 'yellow', 'yellow']);
    expect(original.equals(before)).toBe(true);
  });
});
