import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import sharp from 'sharp';
import { AuditService } from '../audit/audit.service';
import { ConsentService } from '../consent/consent.service';
import { StorageService } from '../media/storage.service';
import { PrismaService } from '../prisma/prisma.service';
import { PatientReportsService } from './patient-reports.service';

describe('patient summary profile image (NFR-07)', () => {
  it('auto-orients before resizing without modifying the original', async () => {
    const pixels = Buffer.alloc(80 * 40 * 3);
    for (let y = 0; y < 40; y++) {
      for (let x = 0; x < 80; x++) {
        pixels.set(
          y < 20 && x < 40 ? [255, 0, 0] : [0, 0, 255],
          (y * 80 + x) * 3,
        );
      }
    }
    const original = await sharp(pixels, {
      raw: { width: 80, height: 40, channels: 3 },
    })
      .withMetadata({ orientation: 6 })
      .png()
      .toBuffer();
    const before = Buffer.from(original);
    const storage = { getObject: jest.fn().mockResolvedValue(original) };
    const module = await Test.createTestingModule({
      providers: [
        PatientReportsService,
        { provide: PrismaService, useValue: {} },
        { provide: ConsentService, useValue: {} },
        { provide: StorageService, useValue: storage },
        { provide: AuditService, useValue: {} },
        { provide: ConfigService, useValue: { getOrThrow: () => '400' } },
      ],
    }).compile();
    const service = module.get(PatientReportsService);
    const result = await service['loadImage']('profile');
    expect(result).not.toBeNull();
    const { data, info } = await sharp(result!)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect({ width: info.width, height: info.height }).toEqual({
      width: 40,
      height: 80,
    });
    const topRight = (10 * info.width + 30) * info.channels;
    expect([...data.subarray(topRight, topRight + 3)]).toEqual([255, 0, 0]);
    expect((await sharp(result!).metadata()).orientation).toBeUndefined();
    expect(original.equals(before)).toBe(true);
    await module.close();
  });
});
