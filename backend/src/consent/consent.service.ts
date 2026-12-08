import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { Prisma, type PatientConsent } from '@prisma/client';
import type { Request } from 'express';
import type { AuthContext } from '../auth/auth.types';
import { AuditAction, AuditItemType } from '../audit/audit.constants';
import { buildAuditContext } from '../audit/audit-context';
import { AuditService } from '../audit/audit.service';
import { diffObjects } from '../audit/diff-objects';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../media/storage.service';
import type { ObtainConsentDto } from './dto/obtain-consent.dto';

type Transaction = Prisma.TransactionClient;

interface CreatedConsent {
  consent: PatientConsent;
  signatureFileKey: string;
}

@Injectable()
export class ConsentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  async getCurrent(hospitalId: string) {
    const version = await this.prisma.consentStatementVersion.findFirst({
      where: { hospitalId, status: 'published' },
      select: {
        id: true,
        versionNumber: true,
        effectiveAt: true,
        translations: {
          where: { languageCode: { in: ['th', 'en'] } },
          select: { languageCode: true, statementText: true },
        },
      },
    });
    if (!version) throw consentNotPublished();

    return {
      version: version.versionNumber,
      effectiveAt: version.effectiveAt,
      translations: Object.fromEntries(
        version.translations.map(({ languageCode, statementText }) => [
          languageCode,
          statementText,
        ]),
      ),
    };
  }

  async assertValidConsent(
    patientId: string,
    hospitalId: string,
  ): Promise<void> {
    const consent = await this.prisma.patientConsent.findFirst({
      where: {
        patientId,
        hospitalId,
        status: 'valid',
        patient: { status: 'active', deletedAt: null },
      },
      select: { id: true },
    });
    if (!consent) {
      throw new ForbiddenException({
        code: 'CONSENT_REQUIRED',
        message: 'A valid patient consent is required',
      });
    }
  }

  async createConsentInTransaction(
    tx: Transaction,
    patientId: string,
    hospitalId: string,
    context: AuthContext,
    request: Request,
    input: ObtainConsentDto,
  ): Promise<CreatedConsent> {
    const decodedSignature = decodeSignature(input.signatureImage);
    const version = await tx.consentStatementVersion.findFirst({
      where: { hospitalId, status: 'published' },
      select: {
        id: true,
        versionNumber: true,
        translations: {
          where: { languageCode: input.language },
          select: { statementText: true },
        },
      },
    });
    if (!version) throw consentNotPublished();
    const translation = version.translations[0];
    if (!translation) throw consentNotPublished();

    const id = randomUUID();
    const signatureFileKey = `hospitals/${hospitalId}/patients/${patientId}/consent/${id}.png`;
    await this.storage.putObject(signatureFileKey, decodedSignature);

    try {
      const previous = await tx.patientConsent.findFirst({
        where: { hospitalId, patientId, status: 'valid' },
        select: { id: true, status: true },
      });
      if (previous) {
        await tx.patientConsent.update({
          where: { id: previous.id },
          data: { status: 'superseded' },
        });
        await this.audit.record(
          {
            ...buildAuditContext(context, request),
            action: AuditAction.UPDATED,
            itemType: AuditItemType.CONSENT,
            itemId: previous.id,
            patientId,
            changes: diffObjects(
              { status: previous.status },
              { status: 'superseded' },
            ),
          },
          tx,
        );
      }

      const consentedAt = new Date();
      const consent = await tx.patientConsent.create({
        data: {
          id,
          hospitalId,
          patientId,
          consentStatementVersionId: version.id,
          languageCode: input.language,
          exactStatementText: translation.statementText,
          statementTextSha256: createHash('sha256')
            .update(translation.statementText, 'utf8')
            .digest('hex'),
          signatureFileKey,
          signerName: input.signerName.trim(),
          signerRole: input.signerRole,
          signerRelationship: input.relationship?.trim() ?? null,
          obtainedBy: context.userId,
          obtainedByRole: context.role,
          consentedAt,
          status: 'valid',
        },
      });
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.CREATED,
          itemType: AuditItemType.CONSENT,
          itemId: consent.id,
          patientId,
          changes: {
            status: { old: null, new: 'valid' },
            version: { old: null, new: version.versionNumber },
            language: { old: null, new: input.language },
          },
        },
        tx,
      );
      return { consent, signatureFileKey };
    } catch (error) {
      try {
        await this.storage.removeObject(signatureFileKey);
      } catch (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          'Consent creation failed and the uploaded signature could not be removed',
        );
      }
      throw error;
    }
  }

  async signPendingConsent(
    patientId: string,
    hospitalId: string,
    context: AuthContext,
    request: Request,
    input: ObtainConsentDto,
  ) {
    const patient = await this.findActivePatient(patientId, hospitalId);
    let signatureFileKey: string | null = null;
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const created = await this.createConsentInTransaction(
          tx,
          patient.id,
          hospitalId,
          context,
          request,
          input,
        );
        signatureFileKey = created.signatureFileKey;
        return created;
      });
      return toSafeConsent(result.consent);
    } catch (error) {
      if (signatureFileKey) await this.storage.removeObject(signatureFileKey);
      throw error;
    }
  }

  async getPatientConsent(
    patientId: string,
    hospitalId: string,
    documentAudit?: { context: AuthContext; request: Request },
  ) {
    const record = await this.findPatientConsentDetails(patientId, hospitalId);
    const legacyConsent = await this.toLegacyPatientConsent(record.consent);
    const consent = record.consent;

    if (!documentAudit) return legacyConsent;

    await this.audit.record({
      ...buildAuditContext(documentAudit.context, documentAudit.request),
      action: AuditAction.VIEW,
      itemType: AuditItemType.CONSENT,
      itemId: consent?.id ?? null,
      patientId,
    });

    return {
      ...legacyConsent,
      hospitalName: record.hospitalName,
      patient: {
        name: `${record.patientFirstName} ${record.patientLastName}`,
        hn: record.patientHn,
      },
      signedAt: consent?.consentedAt ?? null,
      obtainedBy: consent
        ? {
            id: consent.obtainedBy,
            name: `${consent.obtainer.firstName} ${consent.obtainer.lastName}`,
            title: consent.obtainer.title,
            role: consent.obtainedByRole,
          }
        : null,
      consentStatus: {
        status: legacyConsent.status,
        withdrawnAt: consent?.withdrawnAt ?? null,
        withdrawalReason: consent?.withdrawalReason ?? null,
      },
    };
  }

  async getPatientConsentDocument(
    patientId: string,
    hospitalId: string,
    context: AuthContext,
    request: Request,
  ) {
    return this.getPatientConsent(patientId, hospitalId, { context, request });
  }

  async getPatientConsentReportData(patientId: string, hospitalId: string) {
    return this.findPatientConsentDetails(patientId, hospitalId);
  }

  async recordConsentDocumentPrint(
    patientId: string,
    hospitalId: string,
    context: AuthContext,
    request: Request,
    format: 'print' | 'pdf',
  ): Promise<void> {
    const record = await this.findPatientConsentDetails(patientId, hospitalId);
    await this.audit.record({
      ...buildAuditContext(context, request),
      action: AuditAction.PRINT,
      itemType: AuditItemType.CONSENT,
      itemId: record.consent?.id ?? null,
      patientId,
      changes: { format },
    });
  }

  async withdrawConsent(
    patientId: string,
    hospitalId: string,
    context: AuthContext,
    request: Request,
    reason: string,
  ) {
    await this.findActivePatient(patientId, hospitalId);
    const current = await this.prisma.patientConsent.findFirst({
      where: { patientId, hospitalId, status: 'valid' },
      select: {
        id: true,
        status: true,
        withdrawnAt: true,
        withdrawalReason: true,
      },
    });
    if (!current) {
      throw new ConflictException({
        code: 'CONSENT_NOT_VALID',
        message: 'There is no valid consent to withdraw',
      });
    }

    const withdrawnAt = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.patientConsent.update({
        where: { id: current.id },
        data: {
          status: 'withdrawn',
          withdrawalReason: reason.trim(),
          withdrawnAt,
          withdrawnBy: context.userId,
          withdrawnByRole: context.role,
        },
      });
      await this.audit.record(
        {
          ...buildAuditContext(context, request),
          action: AuditAction.UPDATED,
          itemType: AuditItemType.CONSENT,
          itemId: current.id,
          patientId,
          changes: diffObjects(
            {
              status: current.status,
              withdrawalReason: current.withdrawalReason,
              withdrawnAt: current.withdrawnAt,
            },
            {
              status: 'withdrawn',
              withdrawalReason: reason.trim(),
              withdrawnAt,
            },
          ),
        },
        tx,
      );
    });
    return { status: 'withdrawn', withdrawnAt };
  }

  async activePatientExists(
    tx: Transaction,
    patientId: string,
    hospitalId: string,
  ): Promise<boolean> {
    return Boolean(
      await tx.patient.findFirst({
        where: {
          id: patientId,
          hospitalId,
          status: 'active',
          deletedAt: null,
        },
        select: { id: true },
      }),
    );
  }

  async removePreparedSignature(key: string): Promise<void> {
    await this.storage.removeObject(key);
  }

  private async findActivePatient(patientId: string, hospitalId: string) {
    const patient = await this.prisma.patient.findFirst({
      where: { id: patientId, hospitalId, status: 'active', deletedAt: null },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient not found');
    return patient;
  }

  private async findPatientConsentDetails(
    patientId: string,
    hospitalId: string,
  ) {
    const patient = await this.prisma.patient.findFirst({
      where: {
        id: patientId,
        hospitalId,
        status: 'active',
        deletedAt: null,
      },
      select: {
        firstName: true,
        lastName: true,
        patientHn: true,
        hospital: { select: { nameEn: true } },
        consents: {
          where: { hospitalId },
          orderBy: { consentedAt: 'desc' },
          take: 1,
          select: {
            id: true,
            status: true,
            languageCode: true,
            exactStatementText: true,
            signerName: true,
            signerRole: true,
            signerRelationship: true,
            consentedAt: true,
            signatureFileKey: true,
            withdrawalReason: true,
            withdrawnAt: true,
            obtainedBy: true,
            obtainedByRole: true,
            obtainer: {
              select: { firstName: true, lastName: true, title: true },
            },
            version: { select: { versionNumber: true, status: true } },
          },
        },
      },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    return {
      patientFirstName: patient.firstName,
      patientLastName: patient.lastName,
      patientHn: patient.patientHn,
      hospitalName: patient.hospital.nameEn,
      consent: patient.consents[0] ?? null,
    };
  }

  private async toLegacyPatientConsent(
    consent: Awaited<
      ReturnType<ConsentService['findPatientConsentDetails']>
    >['consent'],
  ) {
    if (!consent) return { status: 'pending' as const };

    return {
      status: consent.status,
      text: consent.exactStatementText,
      version: consent.version.versionNumber,
      language: consent.languageCode,
      signer: {
        name: consent.signerName,
        role: consent.signerRole,
        relationship: consent.signerRelationship,
      },
      consentedAt: consent.consentedAt,
      obtainedBy: {
        id: consent.obtainedBy,
        name: `${consent.obtainer.firstName} ${consent.obtainer.lastName}`,
      },
      withdrawnAt: consent.withdrawnAt,
      withdrawalReason: consent.withdrawalReason,
      signatureUrl: consent.signatureFileKey
        ? await this.storage.presignedGetUrl(consent.signatureFileKey, 300)
        : null,
    };
  }
}

function consentNotPublished(): ConflictException {
  return new ConflictException({
    code: 'CONSENT_NOT_PUBLISHED',
    message: 'No consent statement is published for this hospital',
  });
}

function decodeSignature(signatureImage: string): Buffer {
  const image = Buffer.from(signatureImage, 'base64');
  if (
    image.byteLength === 0 ||
    image.byteLength > 500 * 1024 ||
    image.toString('base64').replace(/=+$/, '') !==
      signatureImage.replace(/=+$/, '') ||
    !image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  ) {
    throw new BadRequestException(
      'signatureImage must be a PNG no larger than 500 KB',
    );
  }
  return image;
}

function toSafeConsent(consent: PatientConsent) {
  return {
    id: consent.id,
    status: consent.status,
    language: consent.languageCode,
    signer: {
      name: consent.signerName,
      role: consent.signerRole,
      relationship: consent.signerRelationship,
    },
    consentedAt: consent.consentedAt,
  };
}
