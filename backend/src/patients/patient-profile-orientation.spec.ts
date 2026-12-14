import { Test } from '@nestjs/testing';
import express from 'express';
import type { Request } from 'express';
import sharp from 'sharp';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../auth/auth.types';
import { StorageService } from '../media/storage.service';
import { PrismaService } from '../prisma/prisma.service';
import { PatientProfileService } from './patient-profile.service';

describe('patient photo upload (NFR-07)', () => {
  it('stores the uploaded original bytes unchanged alongside an oriented thumbnail', async () => {
    const bytes = await sharp({
      create: { width: 80, height: 40, channels: 3, background: '#ff0000' },
    })
      .withMetadata({ orientation: 6 })
      .png()
      .toBuffer();
    const uploadedBytes = Buffer.from(bytes);
    const objects = new Map<string, Buffer>();
    const storage = {
      putObject: jest.fn((key: string, value: Buffer) => {
        objects.set(key, Buffer.from(value));
        return Promise.resolve();
      }),
      presignedGetUrl: jest.fn().mockResolvedValue('url'),
    };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'patient' }]),
      patientPhoto: {
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        create: jest.fn().mockResolvedValue({
          id: 'photo',
          uploadedAt: new Date(),
          isCurrent: true,
          contentType: 'image/png',
          fileSizeBytes: BigInt(bytes.length),
          widthPixels: 80,
          heightPixels: 40,
        }),
      },
    };
    const prisma = {
      patient: { findFirst: jest.fn().mockResolvedValue({ id: 'patient' }) },
      $transaction: (action: (transaction: typeof tx) => Promise<unknown>) =>
        action(tx),
    };
    const module = await Test.createTestingModule({
      providers: [
        PatientProfileService,
        { provide: PrismaService, useValue: prisma },
        { provide: StorageService, useValue: storage },
        { provide: AuditService, useValue: { record: jest.fn() } },
      ],
    }).compile();
    const service = module.get(PatientProfileService);
    const context: AuthContext = {
      userId: 'user',
      hospitalId: 'hospital',
      sessionId: 'session',
      interface: 'app',
      role: 'doctor',
    };
    const request = Object.assign(Object.create(express.request) as Request, {
      authContext: context,
      get: () => undefined,
    });
    Object.defineProperty(request, 'ip', { value: '127.0.0.1' });
    const file: Express.Multer.File = {
      fieldname: 'file',
      originalname: 'phone.png',
      encoding: '7bit',
      mimetype: 'image/png',
      size: bytes.length,
      buffer: bytes,
      stream: undefined!,
      destination: '',
      filename: '',
      path: '',
    };
    await service.uploadPhoto(context, request, 'patient', file);

    const original = [...objects].find(([key]) => key.endsWith('.png'))?.[1];
    const thumbnail = [...objects].find(([key]) =>
      key.endsWith('.thumbnail.jpg'),
    )?.[1];
    expect(original).toEqual(uploadedBytes);
    expect(bytes).toEqual(uploadedBytes);
    if (!thumbnail) throw new Error('Thumbnail was not stored');
    const metadata = await sharp(thumbnail).metadata();
    expect(metadata).toMatchObject({ width: 40, height: 80 });
    expect(metadata.orientation).toBeUndefined();
    await module.close();
  });
});
