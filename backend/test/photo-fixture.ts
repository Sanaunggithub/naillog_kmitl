import type { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { photoExtension, photoFileName } from '../src/media/photo-file-name';

/**
 * Adds the id and the readable file_name a real upload stores, built from the
 * patient's HN with the application's own naming rules.
 */
export async function photoFixture<
  T extends {
    id?: string;
    patientId: string;
    area: string;
    digit: number;
    mode: string;
    takenAt: Date;
    originalFileKey: string;
    contentType?: string | null;
  },
>(
  prisma: PrismaClient,
  data: T,
): Promise<T & { id: string; fileName: string }> {
  const id = data.id ?? randomUUID();
  const patient = await prisma.patient.findUniqueOrThrow({
    where: { id: data.patientId },
    select: { patientHn: true },
  });
  return {
    ...data,
    id,
    fileName: photoFileName({
      id,
      patientHn: patient.patientHn,
      area: data.area,
      digit: data.digit,
      mode: data.mode,
      takenAt: data.takenAt,
      extension: photoExtension(data.contentType ?? null, data.originalFileKey),
    }),
  };
}
