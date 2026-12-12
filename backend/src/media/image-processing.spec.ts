import sharp from 'sharp';
import {
  applyPhotoEdits,
  hasPhotoEdits,
  readPhotoCrop,
  renderDisplayImage,
} from './image-processing';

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
    const pngType = { extension: 'png', contentType: 'image/png' } as const;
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
