import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import archiver from 'archiver';
import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import type { Request, Response } from 'express';
import { Readable } from 'node:stream';
import { join } from 'node:path';
import type { AuthContext } from '../auth/auth.types';
import { AuditAction, AuditItemType } from '../audit/audit.constants';
import { buildAuditContext } from '../audit/audit-context';
import { AuditService } from '../audit/audit.service';
import { ConsentService } from '../consent/consent.service';
import { StorageService } from '../media/storage.service';
import { PrismaService } from '../prisma/prisma.service';
import type { PatientReportQueryDto } from './dto/patient-report-query.dto';
import type {
  PatientPhotoComparisonQueryDto,
  PatientPhotoReportQueryDto,
} from './dto/patient-photo-report-query.dto';
import type { PatientPhotosZipQueryDto } from './dto/patient-photos-zip-query.dto';

type PdfDocument = PDFKit.PDFDocument;

const TIME_ZONE = 'Asia/Bangkok';
const PAGE_MARGINS = { top: 88, bottom: 0, left: 40, right: 40 };
const FOOTER_HEIGHT = 82;
const FONT_REGULAR = 'Sarabun';
const FONT_BOLD = 'SarabunBold';

type ReportLanguage = 'th' | 'en';

export interface GeneratedReport {
  buffer: Buffer;
  patientHn: string;
  generatedAt: Date;
}

export interface PreparedPatientPhotosZip {
  patientHn: string;
  generatedAt: Date;
  files: Array<{
    objectKey: string;
    archiveName: string;
    area: string;
    digit: number;
    mode: string;
    takenAt: Date;
    capturedBy: string;
  }>;
  manifest: Buffer;
}

interface LocalizedLabels {
  hospital: string;
  patient: string;
  hn: string;
  gender: string;
  dateOfBirth: string;
  age: string;
  nationality: string;
  phone: string;
  email: string;
  consentStatus: string;
  diagnosis: string;
  profilePhoto: string;
  logCount: string;
  photoCount: string;
  lastVisit: string;
  photoLogs: string;
  dateTime: string;
  capturedBy: string;
  clinical: string;
  dermoscope: string;
  areas: string;
  noPhotoLogs: string;
  producedBy: string;
  printDateTime: string;
  page: string;
  confidential: string;
  consentDocument: string;
  statementVersion: string;
  language: string;
  signer: string;
  relationship: string;
  signedAt: string;
  obtainedBy: string;
  status: string;
  withdrawalDate: string;
  withdrawalReason: string;
  signature: string;
  imageUnavailable: string;
  photoReport: string;
  comparisonSheet: string;
  log: string;
  position: string;
  mode: string;
  digit: string;
  notes: string;
  dateDifference: string;
  days: string;
  pending: string;
  valid: string;
  withdrawn: string;
  superseded: string;
  years: string;
  consentPatient: string;
  consentLegalRepresentative: string;
  consentOther: string;
  roleDoctor: string;
  roleStaff: string;
  roleHospitalAdmin: string;
}

const LABELS: Record<ReportLanguage, LocalizedLabels> = {
  en: {
    hospital: 'Hospital',
    patient: 'Patient',
    hn: 'HN',
    gender: 'Gender',
    dateOfBirth: 'Date of birth',
    age: 'Age',
    nationality: 'Nationality',
    phone: 'Phone',
    email: 'Email',
    consentStatus: 'Consent status',
    diagnosis: 'Current diagnosis',
    profilePhoto: 'Profile photo',
    logCount: 'Photo logs',
    photoCount: 'Photos',
    lastVisit: 'Last visit',
    photoLogs: 'Photo log history',
    dateTime: 'Date and time',
    capturedBy: 'Captured by / role',
    clinical: 'Clinical',
    dermoscope: 'Dermoscope',
    areas: 'Areas',
    noPhotoLogs: 'No photo logs',
    producedBy: 'Produced by',
    printDateTime: 'Print date and time',
    page: 'Page',
    confidential:
      'CONFIDENTIAL: Contains protected patient health information. Handle securely.',
    consentDocument: 'Signed consent document',
    statementVersion: 'Statement version',
    language: 'Language',
    signer: 'Signer',
    relationship: 'Relationship',
    signedAt: 'Signed date and time',
    obtainedBy: 'Obtained by',
    status: 'Status',
    withdrawalDate: 'Withdrawal date and time',
    withdrawalReason: 'Withdrawal reason',
    signature: 'Signature',
    imageUnavailable: 'Image unavailable',
    photoReport: 'Photo report',
    comparisonSheet: 'Photo comparison',
    log: 'Log',
    position: 'Position',
    mode: 'Mode',
    digit: 'Digit',
    notes: 'Notes',
    dateDifference: 'Difference from previous',
    days: 'days',
    pending: 'Pending',
    valid: 'Valid',
    withdrawn: 'Withdrawn',
    superseded: 'Superseded',
    years: 'years',
    consentPatient: 'Patient',
    consentLegalRepresentative: 'Legal representative',
    consentOther: 'Other',
    roleDoctor: 'Doctor',
    roleStaff: 'Hospital staff',
    roleHospitalAdmin: 'Hospital admin',
  },
  th: {
    hospital: 'โรงพยาบาล',
    patient: 'ผู้ป่วย',
    hn: 'HN',
    gender: 'เพศ',
    dateOfBirth: 'วันเกิด',
    age: 'อายุ',
    nationality: 'สัญชาติ',
    phone: 'โทรศัพท์',
    email: 'อีเมล',
    consentStatus: 'สถานะความยินยอม',
    diagnosis: 'การวินิจฉัยปัจจุบัน',
    profilePhoto: 'รูปประจำตัว',
    logCount: 'บันทึกภาพ',
    photoCount: 'จำนวนภาพ',
    lastVisit: 'เข้ารับบริการล่าสุด',
    photoLogs: 'ประวัติบันทึกภาพ',
    dateTime: 'วันและเวลา',
    capturedBy: 'ผู้บันทึก / บทบาท',
    clinical: 'ภาพคลินิก',
    dermoscope: 'ภาพเดอร์โมสโคป',
    areas: 'บริเวณ',
    noPhotoLogs: 'ไม่มีบันทึกภาพ',
    producedBy: 'จัดทำโดย',
    printDateTime: 'วันและเวลาที่พิมพ์',
    page: 'หน้า',
    confidential: 'เอกสารลับ: มีข้อมูลสุขภาพของผู้ป่วย โปรดจัดเก็บและใช้งานอย่างปลอดภัย',
    consentDocument: 'เอกสารความยินยอมที่ลงนามแล้ว',
    statementVersion: 'ฉบับความยินยอม',
    language: 'ภาษา',
    signer: 'ผู้ลงนาม',
    relationship: 'ความสัมพันธ์',
    signedAt: 'วันและเวลาที่ลงนาม',
    obtainedBy: 'ผู้บันทึกความยินยอม',
    status: 'สถานะ',
    withdrawalDate: 'วันและเวลาที่ถอนความยินยอม',
    withdrawalReason: 'เหตุผลที่ถอนความยินยอม',
    signature: 'ลายมือชื่อ',
    imageUnavailable: 'ไม่สามารถแสดงรูปภาพได้',
    photoReport: 'รายงานภาพถ่าย',
    comparisonSheet: 'เปรียบเทียบภาพถ่าย',
    log: 'บันทึกภาพ',
    position: 'ตำแหน่ง',
    mode: 'โหมด',
    digit: 'นิ้ว',
    notes: 'บันทึก',
    dateDifference: 'ระยะห่างจากภาพก่อนหน้า',
    days: 'วัน',
    pending: 'รอดำเนินการ',
    valid: 'มีผล',
    withdrawn: 'ถอนความยินยอมแล้ว',
    superseded: 'ถูกแทนที่',
    years: 'ปี',
    consentPatient: 'ผู้ป่วย',
    consentLegalRepresentative: 'ผู้แทนโดยชอบธรรม',
    consentOther: 'อื่น ๆ',
    roleDoctor: 'แพทย์',
    roleStaff: 'เจ้าหน้าที่โรงพยาบาล',
    roleHospitalAdmin: 'ผู้ดูแลโรงพยาบาล',
  },
};

export class ReportCapacityException extends ServiceUnavailableException {
  constructor() {
    super('Report generation is busy; retry shortly');
  }
}

@Injectable()
export class PatientReportsService {
  private readonly maxBytes: number;
  private readonly maxConcurrency: number;
  private readonly imageMaxPixels: number;
  private readonly maxPhotos: number;
  private readonly zipMaxFiles: number;
  private readonly zipMaxBytes: number;
  private activeReports = 0;
  private readonly regularFont = join(
    process.cwd(),
    'assets',
    'fonts',
    'THSarabunNew-Regular.ttf',
  );
  private readonly boldFont = join(
    process.cwd(),
    'assets',
    'fonts',
    'THSarabunNew-Bold.ttf',
  );

  constructor(
    private readonly prisma: PrismaService,
    private readonly consent: ConsentService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    config: ConfigService,
  ) {
    this.maxBytes = Number(config.getOrThrow<string>('REPORT_MAX_BYTES'));
    this.maxConcurrency = Number(
      config.getOrThrow<string>('REPORT_MAX_CONCURRENCY'),
    );
    this.imageMaxPixels = Number(
      config.getOrThrow<string>('REPORT_IMAGE_MAX_PX'),
    );
    this.maxPhotos = Number(config.getOrThrow<string>('REPORT_MAX_PHOTOS'));
    this.zipMaxFiles = Number(
      config.getOrThrow<string>('REPORT_ZIP_MAX_FILES'),
    );
    this.zipMaxBytes = Number(
      config.getOrThrow<string>('REPORT_ZIP_MAX_BYTES'),
    );
  }

  async consentReport(
    patientId: string,
    context: AuthContext,
    request: Request,
    query: PatientReportQueryDto,
  ): Promise<GeneratedReport> {
    return this.withCapacity(async () => {
      const hospitalId = requireHospital(context);
      const record = await this.consent.getPatientConsentReportData(
        patientId,
        hospitalId,
      );
      const consent = record.consent;
      if (!consent) throw new NotFoundException('Signed consent not found');

      const language = await this.resolveLanguage(
        context.userId,
        hospitalId,
        query.lang,
      );
      const labels = LABELS[language];
      const generatedAt = new Date();
      const producer = await this.prisma.user.findUniqueOrThrow({
        where: { id: context.userId },
        select: { firstName: true, lastName: true },
      });
      const signature = consent.signatureFileKey
        ? await this.loadImage(consent.signatureFileKey)
        : null;
      const status =
        consent.status === 'withdrawn'
          ? 'withdrawn'
          : consent.version.status === 'superseded'
            ? 'superseded'
            : consent.status;

      const buffer = await buildPdfBuffer(
        this.maxBytes,
        query.pageSize,
        this.regularFont,
        this.boldFont,
        (doc) => {
          writeSection(doc, labels.consentDocument);
          writeField(doc, labels.hospital, record.hospitalName);
          writeField(
            doc,
            labels.patient,
            `${record.patientFirstName} ${record.patientLastName}`,
          );
          writeField(doc, labels.hn, record.patientHn);
          writeField(
            doc,
            labels.statementVersion,
            consent.version.versionNumber,
          );
          writeField(doc, labels.language, consent.languageCode.toUpperCase());
          writeField(
            doc,
            labels.signer,
            `${consent.signerName} (${translateSignerRole(
              consent.signerRole,
              labels,
            )})`,
          );
          if (
            consent.signerRole === 'legal_representative' &&
            consent.signerRelationship
          ) {
            writeField(doc, labels.relationship, consent.signerRelationship);
          }
          writeField(
            doc,
            labels.signedAt,
            formatDateTime(consent.consentedAt, language),
          );
          writeField(
            doc,
            labels.obtainedBy,
            `${consent.obtainer.firstName} ${consent.obtainer.lastName} (${translateRole(
              consent.obtainedByRole,
              labels,
            )})`,
          );
          writeField(doc, labels.status, translateStatus(status, labels));
          if (consent.status === 'withdrawn') {
            if (consent.withdrawnAt) {
              writeField(
                doc,
                labels.withdrawalDate,
                formatDateTime(consent.withdrawnAt, language),
              );
            }
            if (consent.withdrawalReason) {
              writeField(
                doc,
                labels.withdrawalReason,
                consent.withdrawalReason,
              );
            }
          }
          writeSection(doc, labels.consentDocument);
          writeParagraph(doc, consent.exactStatementText);
          writeSection(doc, labels.signature);
          writeImageOrPlaceholder(
            doc,
            signature,
            labels.imageUnavailable,
            230,
            110,
          );
        },
        {
          hospitalName: record.hospitalName,
          patientName: `${record.patientFirstName} ${record.patientLastName}`,
          patientHn: record.patientHn,
          context,
          labels,
          language,
          generatedAt,
          producerName: `${producer.firstName} ${producer.lastName}`,
        },
      );

      await this.audit.record({
        ...buildAuditContext(context, request),
        action: AuditAction.EXPORT,
        itemType: AuditItemType.CONSENT,
        itemId: consent.id,
        patientId,
        changes: { kind: 'consent_report', format: 'pdf' },
      });

      return { buffer, patientHn: record.patientHn, generatedAt };
    });
  }

  async patientSummary(
    patientId: string,
    context: AuthContext,
    request: Request,
    query: PatientReportQueryDto,
  ): Promise<GeneratedReport> {
    return this.withCapacity(async () => {
      const hospitalId = requireHospital(context);
      const patient = await this.prisma.patient.findFirst({
        where: {
          id: patientId,
          hospitalId,
          status: 'active',
          deletedAt: null,
        },
        select: {
          id: true,
          patientHn: true,
          firstName: true,
          lastName: true,
          gender: true,
          dateOfBirth: true,
          nationality: true,
          mobilePhone: true,
          email: true,
          hospital: { select: { nameEn: true } },
          photos: {
            where: { isCurrent: true, deletedAt: null },
            orderBy: [{ uploadedAt: 'desc' }, { id: 'desc' }],
            take: 1,
            select: { fileKey: true },
          },
          diagnosisHistory: {
            where: { endedAt: null },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 1,
            select: { diagnosisLabel: true },
          },
          photoLogs: {
            where: {
              hospitalId,
              status: 'active',
              deletedAt: null,
            },
            orderBy: [{ capturedAt: 'desc' }, { id: 'desc' }],
            select: {
              capturedAt: true,
              capturedByRole: true,
              capturer: { select: { firstName: true, lastName: true } },
              photos: {
                where: { status: 'active', deletedAt: null },
                select: { mode: true, area: true },
              },
            },
          },
        },
      });
      if (!patient) throw new NotFoundException('Patient not found');
      const consentRecord = await this.consent.getPatientConsentReportData(
        patientId,
        hospitalId,
      );

      const language = await this.resolveLanguage(
        context.userId,
        hospitalId,
        query.lang,
      );
      const labels = LABELS[language];
      const generatedAt = new Date();
      const producer = await this.prisma.user.findUniqueOrThrow({
        where: { id: context.userId },
        select: { firstName: true, lastName: true },
      });
      const currentConsent = consentRecord.consent;
      const consentStatus = currentConsent
        ? currentConsent.status === 'withdrawn'
          ? 'withdrawn'
          : currentConsent.version.status === 'superseded'
            ? 'superseded'
            : currentConsent.status
        : 'pending';
      const profileImage = patient.photos[0]
        ? await this.loadImage(patient.photos[0].fileKey)
        : null;
      const photoCount = patient.photoLogs.reduce(
        (count, log) => count + log.photos.length,
        0,
      );

      const buffer = await buildPdfBuffer(
        this.maxBytes,
        query.pageSize,
        this.regularFont,
        this.boldFont,
        (doc) => {
          writeSection(doc, labels.patient);
          writeField(
            doc,
            labels.patient,
            `${patient.firstName} ${patient.lastName}`,
          );
          writeField(doc, labels.hn, patient.patientHn);
          writeField(doc, labels.gender, patient.gender ?? '-');
          writeField(
            doc,
            labels.dateOfBirth,
            patient.dateOfBirth
              ? formatDate(patient.dateOfBirth, language)
              : '-',
          );
          writeField(
            doc,
            labels.age,
            patient.dateOfBirth
              ? `${calculateAge(patient.dateOfBirth, generatedAt)} ${labels.years}`
              : '-',
          );
          writeField(doc, labels.nationality, patient.nationality ?? '-');
          writeField(doc, labels.phone, patient.mobilePhone ?? '-');
          writeField(doc, labels.email, patient.email ?? '-');
          writeField(
            doc,
            labels.consentStatus,
            translateStatus(consentStatus, labels),
          );
          writeField(
            doc,
            labels.diagnosis,
            patient.diagnosisHistory[0]?.diagnosisLabel ?? '-',
          );
          writeField(doc, labels.logCount, String(patient.photoLogs.length));
          writeField(doc, labels.photoCount, String(photoCount));
          writeField(
            doc,
            labels.lastVisit,
            patient.photoLogs[0]
              ? formatDateTime(patient.photoLogs[0].capturedAt, language)
              : '-',
          );

          if (patient.photos[0]) {
            writeSection(doc, labels.profilePhoto);
            writeImageOrPlaceholder(
              doc,
              profileImage,
              labels.imageUnavailable,
              180,
              180,
            );
          }

          writeSection(doc, labels.photoLogs);
          writePhotoLogTable(doc, patient.photoLogs, labels, language);
        },
        {
          hospitalName: patient.hospital.nameEn,
          patientName: `${patient.firstName} ${patient.lastName}`,
          patientHn: patient.patientHn,
          context,
          labels,
          language,
          generatedAt,
          producerName: `${producer.firstName} ${producer.lastName}`,
        },
      );

      await this.audit.record({
        ...buildAuditContext(context, request),
        action: AuditAction.EXPORT,
        itemType: AuditItemType.PATIENT,
        itemId: patient.id,
        patientId,
        changes: { kind: 'patient_summary', format: 'pdf' },
      });

      return { buffer, patientHn: patient.patientHn, generatedAt };
    });
  }

  async patientPhotoReport(
    patientId: string,
    context: AuthContext,
    request: Request,
    query: PatientPhotoReportQueryDto,
  ): Promise<GeneratedReport> {
    return this.withCapacity(async () => {
      const hospitalId = requireHospital(context);
      const patient = await this.prisma.patient.findFirst({
        where: {
          id: patientId,
          hospitalId,
          status: 'active',
          deletedAt: null,
        },
        select: {
          id: true,
          patientHn: true,
          firstName: true,
          lastName: true,
          hospital: { select: { nameEn: true } },
        },
      });
      if (!patient) throw new NotFoundException('Patient not found');

      if (query.logIds?.length) {
        const validLogCount = await this.prisma.photoLog.count({
          where: {
            id: { in: query.logIds },
            hospitalId,
            patientId,
            status: 'active',
            deletedAt: null,
          },
        });
        if (!validLogCount) throw new NotFoundException('Photo logs not found');
      }

      const photos = await this.prisma.photo.findMany({
        where: {
          patientId,
          hospitalId,
          status: 'active',
          deletedAt: null,
          ...(query.areas?.length ? { area: { in: query.areas } } : {}),
          ...(query.digits?.length ? { digit: { in: query.digits } } : {}),
          ...(query.modes?.length ? { mode: { in: query.modes } } : {}),
          photoLog: {
            hospitalId,
            status: 'active',
            deletedAt: null,
            ...(query.logIds?.length ? { id: { in: query.logIds } } : {}),
            patient: { status: 'active', deletedAt: null },
          },
        },
        orderBy: [
          { photoLog: { capturedAt: 'desc' } },
          { takenAt: 'desc' },
          { id: 'desc' },
        ],
        select: {
          id: true,
          photoLogId: true,
          area: true,
          digit: true,
          mode: true,
          takenAt: true,
          capturedByRole: true,
          originalFileKey: true,
          displayFileKey: true,
          thumbnailFileKey: true,
          cropSettings: true,
          rotationDegrees: true,
          capturer: { select: { firstName: true, lastName: true } },
          photoLog: { select: { capturedAt: true } },
        },
      });
      if (!photos.length) {
        throw new UnprocessableEntityException({
          code: 'REPORT_EMPTY',
          message: 'No photos match the selected filters.',
        });
      }
      if (photos.length > this.maxPhotos) {
        throw new UnprocessableEntityException({
          code: 'REPORT_TOO_LARGE',
          message: 'Narrow the selection to generate this photo report.',
        });
      }

      const logIds = [...new Set(photos.map(({ photoLogId }) => photoLogId))];
      const notes = await this.prisma.note.findMany({
        where: {
          hospitalId,
          photoLogId: { in: logIds },
          status: 'active',
          deletedAt: null,
          photoLog: {
            status: 'active',
            deletedAt: null,
            patient: { id: patientId, status: 'active', deletedAt: null },
          },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          currentText: true,
          createdAt: true,
          authorRole: true,
          author: {
            select: {
              title: true,
              firstName: true,
              lastName: true,
            },
          },
          photoLogId: true,
        },
      });
      const notesByLog = groupBy(notes, (note) => note.photoLogId);
      const images = new Map<string, Buffer | null>();
      for (const photo of photos) {
        images.set(photo.id, await this.loadPhotoImage(photo));
      }

      const language = await this.resolveLanguage(
        context.userId,
        hospitalId,
        query.lang,
      );
      const labels = LABELS[language];
      const generatedAt = new Date();
      const producer = await this.prisma.user.findUniqueOrThrow({
        where: { id: context.userId },
        select: { firstName: true, lastName: true },
      });
      const lastPhotoIndexByLog = new Map<string, number>();
      const capturedAtByLog = new Map<string, Date>();
      photos.forEach((photo, index) => {
        lastPhotoIndexByLog.set(photo.photoLogId, index);
        capturedAtByLog.set(photo.photoLogId, photo.photoLog.capturedAt);
      });
      const buffer = await buildPdfBuffer(
        this.maxBytes,
        query.pageSize,
        this.regularFont,
        this.boldFont,
        (doc) => {
          writeSection(doc, labels.photoReport);
          for (
            let offset = 0;
            offset < photos.length;
            offset += query.photosPerPage
          ) {
            if (offset > 0) doc.addPage();
            const pagePhotos = photos.slice(
              offset,
              offset + query.photosPerPage,
            );
            ensureBodySpace(doc, photoGridHeight(pagePhotos.length) + 32);
            writePhotoGrid(
              doc,
              pagePhotos.map((photo) => ({
                image: images.get(photo.id) ?? null,
                caption: [
                  `${labels.log}: ${formatDateTime(photo.photoLog.capturedAt, language)}`,
                  `${labels.position}: ${formatPhotoArea(photo.area, language)} ${labels.digit} ${photo.digit}`,
                  `${labels.mode}: ${formatPhotoMode(photo.mode, language)}`,
                  formatDateTime(photo.takenAt, language),
                  `${photo.capturer.firstName} ${photo.capturer.lastName} (${translateRole(photo.capturedByRole, labels)})`,
                ],
              })),
              labels.imageUnavailable,
            );
            const completedLogIds = [
              ...new Set(pagePhotos.map((photo) => photo.photoLogId)),
            ].filter(
              (photoLogId) =>
                (lastPhotoIndexByLog.get(photoLogId) ?? -1) <
                offset + pagePhotos.length,
            );
            for (const photoLogId of completedLogIds) {
              const logNotes = notesByLog.get(photoLogId) ?? [];
              if (!logNotes.length) continue;
              const logCapturedAt = capturedAtByLog.get(photoLogId);
              if (!logCapturedAt)
                throw new Error('Photo log timestamp missing');
              writeSection(
                doc,
                `${labels.notes} | ${labels.log}: ${formatDateTime(
                  logCapturedAt,
                  language,
                )}`,
              );
              for (const note of logNotes) {
                const authorName = [
                  note.author.title,
                  note.author.firstName,
                  note.author.lastName,
                ]
                  .filter(Boolean)
                  .join(' ');
                writeParagraph(
                  doc,
                  `${authorName} (${translateRole(note.authorRole, labels)}) | ${formatDateTime(note.createdAt, language)}`,
                  { bold: true, fontSize: 10, gap: 2 },
                );
                writeParagraph(doc, note.currentText, { fontSize: 11, gap: 7 });
              }
            }
          }
        },
        {
          hospitalName: patient.hospital.nameEn,
          patientName: `${patient.firstName} ${patient.lastName}`,
          patientHn: patient.patientHn,
          context,
          labels,
          language,
          generatedAt,
          producerName: `${producer.firstName} ${producer.lastName}`,
        },
      );

      await this.audit.record({
        ...buildAuditContext(context, request),
        action: AuditAction.EXPORT,
        itemType: AuditItemType.PATIENT,
        itemId: patient.id,
        patientId,
        changes: {
          kind: 'photo_report',
          format: 'pdf',
          logCount: logIds.length,
          photoCount: photos.length,
          noteCount: notes.length,
        },
      });
      return { buffer, patientHn: patient.patientHn, generatedAt };
    });
  }

  async patientPhotoComparison(
    patientId: string,
    context: AuthContext,
    request: Request,
    query: PatientPhotoComparisonQueryDto,
  ): Promise<GeneratedReport> {
    return this.withCapacity(async () => {
      const hospitalId = requireHospital(context);
      const patient = await this.prisma.patient.findFirst({
        where: {
          id: patientId,
          hospitalId,
          status: 'active',
          deletedAt: null,
        },
        select: {
          id: true,
          patientHn: true,
          firstName: true,
          lastName: true,
          hospital: { select: { nameEn: true } },
        },
      });
      if (!patient) throw new NotFoundException('Patient not found');

      const found = await this.prisma.photo.findMany({
        where: {
          id: { in: query.photoIds },
          patientId,
          hospitalId,
          status: 'active',
          deletedAt: null,
          photoLog: {
            status: 'active',
            deletedAt: null,
            patient: { status: 'active', deletedAt: null },
          },
        },
        select: {
          id: true,
          photoLogId: true,
          area: true,
          digit: true,
          mode: true,
          takenAt: true,
          capturedByRole: true,
          originalFileKey: true,
          displayFileKey: true,
          thumbnailFileKey: true,
          cropSettings: true,
          rotationDegrees: true,
          capturer: { select: { firstName: true, lastName: true } },
        },
      });
      if (found.length !== query.photoIds.length) {
        throw new NotFoundException('Photo not found');
      }
      const photosById = new Map(found.map((photo) => [photo.id, photo]));
      const photos = query.photoIds.map((id) => photosById.get(id)!);
      const logIds = [...new Set(photos.map(({ photoLogId }) => photoLogId))];
      const noteCount = await this.prisma.note.count({
        where: {
          hospitalId,
          photoLogId: { in: logIds },
          status: 'active',
          deletedAt: null,
          photoLog: {
            status: 'active',
            deletedAt: null,
            patient: { id: patientId, status: 'active', deletedAt: null },
          },
        },
      });
      const images = new Map<string, Buffer | null>();
      for (const photo of photos) {
        images.set(photo.id, await this.loadPhotoImage(photo));
      }

      const language = await this.resolveLanguage(
        context.userId,
        hospitalId,
        query.lang,
      );
      const labels = LABELS[language];
      const generatedAt = new Date();
      const producer = await this.prisma.user.findUniqueOrThrow({
        where: { id: context.userId },
        select: { firstName: true, lastName: true },
      });
      const buffer = await buildPdfBuffer(
        this.maxBytes,
        query.pageSize,
        this.regularFont,
        this.boldFont,
        (doc) => {
          writeSection(doc, labels.comparisonSheet);
          const previousDates: Date[] = [];
          const gridPhotos = photos.map((photo) => {
            const previous = previousDates.at(-1);
            const difference = previous
              ? `${labels.dateDifference}: ${Math.floor(Math.abs(photo.takenAt.getTime() - previous.getTime()) / 86_400_000)} ${labels.days}`
              : null;
            previousDates.push(photo.takenAt);
            return {
              image: images.get(photo.id) ?? null,
              caption: [
                `${labels.position}: ${formatPhotoArea(photo.area, language)} ${labels.digit} ${photo.digit}`,
                `${labels.mode}: ${formatPhotoMode(photo.mode, language)}`,
                formatDateTime(photo.takenAt, language),
                `${photo.capturer.firstName} ${photo.capturer.lastName} (${translateRole(photo.capturedByRole, labels)})`,
                difference,
              ].filter((line): line is string => !!line),
            };
          });
          writePhotoGrid(doc, gridPhotos, labels.imageUnavailable);
        },
        {
          hospitalName: patient.hospital.nameEn,
          patientName: `${patient.firstName} ${patient.lastName}`,
          patientHn: patient.patientHn,
          context,
          labels,
          language,
          generatedAt,
          producerName: `${producer.firstName} ${producer.lastName}`,
        },
      );

      await this.audit.record({
        ...buildAuditContext(context, request),
        action: AuditAction.EXPORT,
        itemType: AuditItemType.PATIENT,
        itemId: patient.id,
        patientId,
        changes: {
          kind: 'comparison_sheet',
          format: 'pdf',
          logCount: logIds.length,
          photoCount: photos.length,
          noteCount,
        },
      });
      return { buffer, patientHn: patient.patientHn, generatedAt };
    });
  }

  async preparePatientPhotosZip(
    patientId: string,
    context: AuthContext,
    request: Request,
    query: PatientPhotosZipQueryDto,
  ): Promise<PreparedPatientPhotosZip> {
    const hospitalId = requireHospital(context);
    const patient = await this.prisma.patient.findFirst({
      where: {
        id: patientId,
        hospitalId,
        status: 'active',
        deletedAt: null,
      },
      select: {
        id: true,
        patientHn: true,
      },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    if (query.photoIds?.length) {
      const validIds = await this.prisma.photo.findMany({
        where: {
          id: { in: query.photoIds },
          patientId,
          hospitalId,
          status: 'active',
          deletedAt: null,
          photoLog: { status: 'active', deletedAt: null },
        },
        select: { id: true },
      });
      if (validIds.length !== query.photoIds.length) {
        throw new NotFoundException('Photo not found');
      }
    }
    if (query.logIds?.length) {
      const validIds = await this.prisma.photoLog.findMany({
        where: {
          id: { in: query.logIds },
          patientId,
          hospitalId,
          status: 'active',
          deletedAt: null,
        },
        select: { id: true },
      });
      if (validIds.length !== query.logIds.length) {
        throw new NotFoundException('Photo log not found');
      }
    }

    const selection = [
      ...(query.photoIds?.length ? [{ id: { in: query.photoIds } }] : []),
      ...(query.logIds?.length ? [{ photoLogId: { in: query.logIds } }] : []),
    ];
    const photos = await this.prisma.photo.findMany({
      where: {
        patientId,
        hospitalId,
        status: 'active',
        deletedAt: null,
        photoLog: {
          status: 'active',
          deletedAt: null,
          patient: { status: 'active', deletedAt: null },
        },
        ...(selection.length ? { OR: selection } : {}),
      },
      orderBy: [{ takenAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        photoLogId: true,
        area: true,
        digit: true,
        mode: true,
        takenAt: true,
        capturedBy: true,
        originalFileKey: true,
        contentType: true,
        capturer: { select: { firstName: true, lastName: true } },
      },
    });
    if (!photos.length) throw new NotFoundException('Photos not found');
    if (photos.length > this.zipMaxFiles) {
      throw reportTooLarge();
    }

    let totalBytes = 0;
    const files: PreparedPatientPhotosZip['files'] = [];
    for (const photo of photos) {
      const size = await this.storage.getObjectSize(photo.originalFileKey);
      if (size === null) throw new NotFoundException('Photo object not found');
      totalBytes += size;
      if (totalBytes > this.zipMaxBytes) throw reportTooLarge();
      const timestamp = formatBangkokFilenameDate(photo.takenAt);
      const extension = photoExtension(
        photo.contentType,
        photo.originalFileKey,
      );
      files.push({
        objectKey: photo.originalFileKey,
        archiveName: `${safeFilePart(photo.area)}-d${photo.digit}-${safeFilePart(photo.mode)}-${timestamp}-${photo.id.slice(0, 8)}.${extension}`,
        area: photo.area,
        digit: photo.digit,
        mode: photo.mode,
        takenAt: photo.takenAt,
        capturedBy: `${photo.capturer.firstName} ${photo.capturer.lastName}`,
      });
    }

    const generatedAt = new Date();
    const manifest = Buffer.from(
      [
        ['file', 'position', 'mode', 'taken at', 'captured by']
          .map(csvCell)
          .join(','),
        ...files.map((file) =>
          [
            file.archiveName,
            `${file.area}-d${file.digit}`,
            file.mode,
            formatDateTime(file.takenAt, 'en'),
            file.capturedBy,
          ]
            .map(csvCell)
            .join(','),
        ),
      ].join('\r\n') + '\r\n',
      'utf8',
    );
    const noteCount = await this.prisma.note.count({
      where: {
        hospitalId,
        photoLogId: {
          in: [...new Set(photos.map(({ photoLogId }) => photoLogId))],
        },
        status: 'active',
        deletedAt: null,
      },
    });

    await this.audit.record({
      ...buildAuditContext(context, request),
      action: AuditAction.EXPORT,
      itemType: AuditItemType.PATIENT,
      itemId: patient.id,
      patientId,
      changes: {
        kind: 'photos_zip',
        format: 'zip',
        logCount: new Set(photos.map(({ photoLogId }) => photoLogId)).size,
        photoCount: photos.length,
        noteCount,
      },
    });

    return { patientHn: patient.patientHn, generatedAt, files, manifest };
  }

  streamPatientPhotosZip(
    prepared: PreparedPatientPhotosZip,
    response: Response,
  ): void {
    const archive = archiver('zip', { zlib: { level: 6 } });
    archive.on('error', (error: Error) => response.destroy(error));
    response.on('close', () => {
      if (!response.writableEnded) archive.abort();
    });
    archive.pipe(response);
    for (const file of prepared.files) {
      archive.append(Readable.from(this.streamStorageObject(file.objectKey)), {
        name: file.archiveName,
      });
    }
    archive.append(prepared.manifest, { name: 'manifest.csv' });
    void archive.finalize().catch((error: unknown) => {
      response.destroy(
        error instanceof Error ? error : new Error('ZIP generation failed'),
      );
    });
  }

  private async *streamStorageObject(key: string): AsyncGenerator<Buffer> {
    const stream = await this.storage.getObjectStream(key);
    if (!stream) throw new Error('Photo object disappeared during export');
    for await (const chunk of stream) {
      yield Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    }
  }

  private async resolveLanguage(
    userId: string,
    hospitalId: string,
    requested?: 'th' | 'en',
  ): Promise<ReportLanguage> {
    if (requested) return requested;
    const preference = await this.prisma.userHospitalPreference.findUnique({
      where: { userId_hospitalId: { userId, hospitalId } },
      select: { language: true },
    });
    return preference?.language === 'th' ? 'th' : 'en';
  }

  private async loadImage(key: string): Promise<Buffer | null> {
    const object = await this.storage.getObject(key);
    if (!object) return null;
    try {
      return await sharp(object)
        .resize({
          width: this.imageMaxPixels,
          height: this.imageMaxPixels,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .png()
        .toBuffer();
    } catch {
      return null;
    }
  }

  private async loadPhotoImage(photo: {
    originalFileKey: string;
    displayFileKey: string | null;
    thumbnailFileKey: string | null;
    cropSettings: unknown;
    rotationDegrees: number;
  }): Promise<Buffer | null> {
    const keys = [
      photo.originalFileKey,
      photo.displayFileKey,
      photo.thumbnailFileKey,
    ].filter(
      (key, index, all): key is string => !!key && all.indexOf(key) === index,
    );
    for (const key of keys) {
      const object = await this.storage.getObject(key);
      if (!object) continue;
      try {
        let transformed = await sharp(object).rotate().toBuffer();
        if (photo.rotationDegrees !== 0) {
          transformed = await sharp(transformed)
            .rotate(photo.rotationDegrees)
            .toBuffer();
        }
        const crop = readCropSettings(photo.cropSettings);
        if (photo.cropSettings !== null && photo.cropSettings !== undefined) {
          if (!crop) continue;
          const metadata = await sharp(transformed).metadata();
          if (
            !metadata.width ||
            !metadata.height ||
            crop.left + crop.width > metadata.width ||
            crop.top + crop.height > metadata.height
          ) {
            continue;
          }
          transformed = await sharp(transformed).extract(crop).toBuffer();
        }
        return await sharp(transformed)
          .resize({
            width: this.imageMaxPixels,
            height: this.imageMaxPixels,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .png()
          .toBuffer();
      } catch {
        continue;
      }
    }
    return null;
  }

  private async withCapacity<T>(operation: () => Promise<T>): Promise<T> {
    if (this.activeReports >= this.maxConcurrency) {
      throw new ReportCapacityException();
    }
    this.activeReports += 1;
    try {
      return await operation();
    } finally {
      this.activeReports -= 1;
    }
  }
}

function requireHospital(context: AuthContext): string {
  if (!context.hospitalId) throw new ForbiddenException();
  return context.hospitalId;
}

function reportTooLarge(): UnprocessableEntityException {
  return new UnprocessableEntityException({
    code: 'REPORT_TOO_LARGE',
    message: 'Narrow the selection to generate this export.',
  });
}

function safeFilePart(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'unknown'
  );
}

function photoExtension(contentType: string | null, objectKey: string): string {
  const knownExtensions: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/heic': 'heic',
    'image/heif': 'heif',
  };
  if (contentType && knownExtensions[contentType.toLowerCase()]) {
    return knownExtensions[contentType.toLowerCase()];
  }
  const extension = objectKey.split('.').at(-1)?.toLowerCase();
  return extension && /^(jpe?g|png|webp|heic|heif)$/.test(extension)
    ? extension
    : 'bin';
}

function formatBangkokFilenameDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}${part('month')}${part('day')}-${part('hour')}${part('minute')}${part('second')}`;
}

function csvCell(value: string): string {
  const safeValue = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safeValue.replaceAll('"', '""')}"`;
}

function buildPdfBuffer(
  maxBytes: number,
  pageSize: PatientReportQueryDto['pageSize'],
  regularFont: string,
  boldFont: string,
  drawBody: (doc: PdfDocument) => void,
  header: {
    hospitalName: string;
    patientName: string;
    patientHn: string;
    context: AuthContext;
    labels: LocalizedLabels;
    language: ReportLanguage;
    generatedAt: Date;
    producerName: string;
  },
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: pageSize === 'letter' ? 'LETTER' : 'A4',
      margins: PAGE_MARGINS,
      bufferPages: true,
      compress: true,
    });
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;
    doc.registerFont(FONT_REGULAR, regularFont);
    doc.registerFont(FONT_BOLD, boldFont);
    doc.on('data', (chunk: Buffer) => {
      if (settled) return;
      totalBytes += chunk.byteLength;
      if (totalBytes > maxBytes) {
        settled = true;
        doc.destroy();
        reject(
          new PayloadTooLargeException(
            'Generated report exceeds REPORT_MAX_BYTES',
          ),
        );
        return;
      }
      chunks.push(chunk);
    });
    doc.once('error', (error: Error) => {
      if (settled) return;
      settled = true;
      reject(error);
    });
    doc.once('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks, totalBytes));
    });

    try {
      drawBody(doc);
      const pages = doc.bufferedPageRange();
      for (let pageIndex = 0; pageIndex < pages.count; pageIndex += 1) {
        doc.switchToPage(pages.start + pageIndex);
        drawSharedHeader(doc, header);
        drawSharedFooter(doc, header, pageIndex + 1, pages.count);
      }
      doc.end();
    } catch (error) {
      if (settled) return;
      settled = true;
      doc.destroy();
      reject(normalizePdfError(error));
    }
  });
}

function normalizePdfError(error: unknown): Error {
  if (error instanceof Error) return error;
  if (typeof error === 'string') return new Error(error);
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return new Error(error.message);
  }
  return new Error('PDF generation failed');
}

function drawSharedHeader(
  doc: PdfDocument,
  header: {
    hospitalName: string;
    patientName: string;
    patientHn: string;
    labels: LocalizedLabels;
  },
): void {
  const width = doc.page.width - PAGE_MARGINS.left - PAGE_MARGINS.right;
  doc.font(FONT_BOLD).fontSize(13);
  doc.text(header.hospitalName, PAGE_MARGINS.left, 13, {
    width,
    lineBreak: false,
  });
  doc.font(FONT_REGULAR).fontSize(11);
  doc.text(
    `${header.labels.patient}: ${header.patientName}    ${header.labels.hn}: ${header.patientHn}`,
    PAGE_MARGINS.left,
    39,
    { width, lineBreak: false },
  );
  doc
    .moveTo(PAGE_MARGINS.left, 64)
    .lineTo(doc.page.width - PAGE_MARGINS.right, 64)
    .lineWidth(0.6)
    .strokeColor('#777777')
    .stroke();
}

function drawSharedFooter(
  doc: PdfDocument,
  header: {
    context: AuthContext;
    labels: LocalizedLabels;
    language: ReportLanguage;
    generatedAt: Date;
    producerName: string;
  },
  page: number,
  totalPages: number,
): void {
  const width = doc.page.width - PAGE_MARGINS.left - PAGE_MARGINS.right;
  const y = doc.page.height - FOOTER_HEIGHT;
  const role = translateRole(header.context.role, header.labels);
  const producerLine = `${header.labels.producedBy} ${header.producerName}, ${role}`;
  const printLine = `${header.labels.printDateTime}: ${formatDateTime(
    header.generatedAt,
    header.language,
  )} (${TIME_ZONE})`;

  doc.font(FONT_REGULAR).fontSize(9);
  doc.text(producerLine, PAGE_MARGINS.left, y, {
    width: width * 0.52,
    lineBreak: false,
  });
  doc.text(printLine, PAGE_MARGINS.left + width * 0.52, y, {
    width: width * 0.48,
    align: 'right',
    lineBreak: false,
  });
  doc.text(
    `${header.labels.page} ${page} ${header.language === 'th' ? 'จาก' : 'of'} ${totalPages}`,
    PAGE_MARGINS.left,
    y + 15,
    { width, lineBreak: false },
  );
  doc
    .fontSize(8.5)
    .text(header.labels.confidential, PAGE_MARGINS.left, y + 31, {
      width,
      lineBreak: false,
    });
}

function writeSection(doc: PdfDocument, title: string): void {
  writeParagraph(doc, title, { bold: true, fontSize: 14, gap: 5 });
}

function writeField(doc: PdfDocument, label: string, value: string): void {
  writeParagraph(doc, `${label}: ${value}`, { fontSize: 12, gap: 2 });
}

function writeParagraph(
  doc: PdfDocument,
  text: string,
  options: { bold?: boolean; fontSize?: number; gap?: number } = {},
): void {
  const font = options.bold ? FONT_BOLD : FONT_REGULAR;
  const fontSize = options.fontSize ?? 12;
  const width = doc.page.width - PAGE_MARGINS.left - PAGE_MARGINS.right;
  doc.font(font).fontSize(fontSize);
  const height = doc.heightOfString(text, { width, lineGap: 2 });
  ensureBodySpace(doc, height + (options.gap ?? 0));
  doc.text(text, { width, lineGap: 2 });
  doc.y += options.gap ?? 0;
}

function ensureBodySpace(doc: PdfDocument, height: number): void {
  if (doc.y + height > doc.page.height - FOOTER_HEIGHT - 8) {
    doc.addPage();
  }
}

function writeImageOrPlaceholder(
  doc: PdfDocument,
  image: Buffer | null,
  placeholder: string,
  maxWidth: number,
  maxHeight: number,
): void {
  if (!image) {
    const height = 48;
    ensureBodySpace(doc, height + 10);
    doc
      .rect(PAGE_MARGINS.left, doc.y, maxWidth, height)
      .lineWidth(0.8)
      .strokeColor('#888888')
      .stroke();
    doc.font(FONT_REGULAR).fontSize(11);
    doc.text(placeholder, PAGE_MARGINS.left + 8, doc.y + 16, {
      width: maxWidth - 16,
      lineBreak: false,
    });
    doc.y += height + 10;
    return;
  }
  const imageHeight = Math.min(maxHeight, Math.max(50, maxWidth * 0.6));
  ensureBodySpace(doc, imageHeight + 10);
  doc.image(image, PAGE_MARGINS.left, doc.y, {
    fit: [maxWidth, maxHeight],
    valign: 'center',
  });
  doc.y += imageHeight + 10;
}

function photoGridHeight(photoCount: number): number {
  const rows = Math.ceil(photoCount / (photoCount === 1 ? 1 : 2));
  const rowHeight =
    photoCount === 1
      ? 350
      : photoCount === 2
        ? 320
        : photoCount <= 4
          ? 300
          : 185;
  return rows * rowHeight;
}

function writePhotoGrid(
  doc: PdfDocument,
  photos: Array<{ image: Buffer | null; caption: string[] }>,
  placeholder: string,
): void {
  const columns = photos.length === 1 ? 1 : 2;
  const rows = Math.ceil(photos.length / columns);
  const rowHeight =
    photos.length === 1
      ? 350
      : photos.length === 2
        ? 320
        : photos.length <= 4
          ? 300
          : 185;
  const width = doc.page.width - PAGE_MARGINS.left - PAGE_MARGINS.right;
  const cellWidth = width / columns;
  const top = doc.y;
  ensureBodySpace(doc, rows * rowHeight);
  const actualTop = doc.y;
  const imageHeight = rowHeight - 85;

  photos.forEach((photo, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const x = PAGE_MARGINS.left + column * cellWidth + 5;
    const y = actualTop + row * rowHeight + 5;
    const imageWidth = cellWidth - 10;
    if (photo.image) {
      doc.image(photo.image, x, y, {
        fit: [imageWidth, imageHeight],
        align: 'center',
        valign: 'center',
      });
    } else {
      doc
        .rect(x, y, imageWidth, imageHeight)
        .lineWidth(0.8)
        .strokeColor('#888888')
        .stroke();
      doc.font(FONT_REGULAR).fontSize(10);
      doc.text(placeholder, x + 8, y + imageHeight / 2 - 7, {
        width: imageWidth - 16,
        align: 'center',
        lineBreak: false,
      });
    }

    doc.font(FONT_REGULAR).fontSize(9.5);
    doc.text(photo.caption.join('\n'), x, y + imageHeight + 8, {
      width: imageWidth,
      height: 75,
      lineGap: 0.5,
    });
  });
  doc.y = actualTop + rows * rowHeight;
  if (doc.y <= top) doc.y = top + rows * rowHeight;
}

function writePhotoLogTable(
  doc: PdfDocument,
  logs: Array<{
    capturedAt: Date;
    capturedByRole: string;
    capturer: { firstName: string; lastName: string };
    photos: Array<{ mode: string; area: string }>;
  }>,
  labels: LocalizedLabels,
  language: ReportLanguage,
): void {
  if (!logs.length) {
    writeParagraph(doc, labels.noPhotoLogs);
    return;
  }

  const contentWidth = doc.page.width - PAGE_MARGINS.left - PAGE_MARGINS.right;
  const widths = [100, 120, 60, 72, contentWidth - 100 - 120 - 60 - 72];
  const headings = [
    labels.dateTime,
    labels.capturedBy,
    labels.clinical,
    labels.dermoscope,
    labels.areas,
  ];
  drawTableRow(doc, headings, widths, true);

  for (const log of logs) {
    const cells = [
      formatDateTime(log.capturedAt, language),
      `${log.capturer.firstName} ${log.capturer.lastName}\n${translateRole(
        log.capturedByRole,
        labels,
      )}`,
      String(log.photos.filter(({ mode }) => mode === 'clinical').length),
      String(log.photos.filter(({ mode }) => mode === 'dermoscope').length),
      [...new Set(log.photos.map(({ area }) => area))].join(', ') || '-',
    ];
    drawTableRow(doc, cells, widths, false);
  }
}

function groupBy<T>(
  values: T[],
  getKey: (value: T) => string,
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const value of values) {
    const key = getKey(value);
    const group = groups.get(key) ?? [];
    group.push(value);
    groups.set(key, group);
  }
  return groups;
}

function readCropSettings(
  value: unknown,
): { left: number; top: number; width: number; height: number } | null {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    !('x' in value) ||
    !('y' in value) ||
    !('width' in value) ||
    !('height' in value)
  ) {
    return null;
  }
  const { x, y, width, height } = value;
  if (
    ![x, y, width, height].every(
      (coordinate) =>
        typeof coordinate === 'number' && Number.isSafeInteger(coordinate),
    ) ||
    (x as number) < 0 ||
    (y as number) < 0 ||
    (width as number) < 1 ||
    (height as number) < 1
  ) {
    return null;
  }
  return {
    left: x as number,
    top: y as number,
    width: width as number,
    height: height as number,
  };
}

function formatPhotoArea(area: string, language: ReportLanguage): string {
  const names: Record<string, { en: string; th: string }> = {
    left_hand: { en: 'Left hand', th: 'มือซ้าย' },
    right_hand: { en: 'Right hand', th: 'มือขวา' },
    left_foot: { en: 'Left foot', th: 'เท้าซ้าย' },
    right_foot: { en: 'Right foot', th: 'เท้าขวา' },
  };
  return names[area]?.[language] ?? area;
}

function formatPhotoMode(mode: string, language: ReportLanguage): string {
  if (mode === 'clinical') return language === 'th' ? 'ภาพคลินิก' : 'Clinical';
  if (mode === 'dermoscope') {
    return language === 'th' ? 'เดอร์โมสโคป' : 'Dermoscope';
  }
  return mode;
}

function drawTableRow(
  doc: PdfDocument,
  cells: string[],
  widths: number[],
  header: boolean,
): void {
  const padding = 4;
  doc.font(header ? FONT_BOLD : FONT_REGULAR).fontSize(header ? 10 : 9.5);
  const heights = cells.map((cell, index) =>
    doc.heightOfString(cell, { width: widths[index] - padding * 2 }),
  );
  const rowHeight = Math.max(
    24,
    ...heights.map((height) => height + padding * 2),
  );
  ensureBodySpace(doc, rowHeight);
  const y = doc.y;
  if (header) {
    doc
      .rect(
        PAGE_MARGINS.left,
        y,
        widths.reduce((a, b) => a + b, 0),
        rowHeight,
      )
      .fillAndStroke('#eeeeee', '#888888');
  } else {
    doc
      .rect(
        PAGE_MARGINS.left,
        y,
        widths.reduce((a, b) => a + b, 0),
        rowHeight,
      )
      .strokeColor('#aaaaaa')
      .stroke();
  }
  let x = PAGE_MARGINS.left;
  for (let index = 0; index < cells.length; index += 1) {
    doc.font(header ? FONT_BOLD : FONT_REGULAR).fontSize(header ? 10 : 9.5);
    doc.text(cells[index], x + padding, y + padding, {
      width: widths[index] - padding * 2,
    });
    if (index > 0) {
      doc
        .moveTo(x, y)
        .lineTo(x, y + rowHeight)
        .lineWidth(0.4)
        .strokeColor('#aaaaaa')
        .stroke();
    }
    x += widths[index];
  }
  doc.y = y + rowHeight;
}

function translateStatus(status: string, labels: LocalizedLabels): string {
  switch (status) {
    case 'valid':
      return labels.valid;
    case 'withdrawn':
      return labels.withdrawn;
    case 'superseded':
      return labels.superseded;
    default:
      return labels.pending;
  }
}

function translateRole(role: string, labels: LocalizedLabels): string {
  switch (role) {
    case 'doctor':
      return labels.roleDoctor;
    case 'hospital_staff':
      return labels.roleStaff;
    case 'hospital_admin':
      return labels.roleHospitalAdmin;
    default:
      return role;
  }
}

function translateSignerRole(role: string, labels: LocalizedLabels): string {
  switch (role) {
    case 'patient':
      return labels.consentPatient;
    case 'legal_representative':
      return labels.consentLegalRepresentative;
    default:
      return labels.consentOther;
  }
}

function formatDateTime(date: Date, language: ReportLanguage): string {
  return new Intl.DateTimeFormat(
    language === 'th' ? 'th-TH-u-ca-buddhist' : 'en-GB',
    {
      timeZone: TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    },
  ).format(date);
}

function formatDate(date: Date, language: ReportLanguage): string {
  return new Intl.DateTimeFormat(
    language === 'th' ? 'th-TH-u-ca-buddhist' : 'en-GB',
    {
      timeZone: TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    },
  ).format(date);
}

function calculateAge(dateOfBirth: Date, now: Date): number {
  const currentParts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(now);
  const currentYear = Number(
    currentParts.find(({ type }) => type === 'year')?.value,
  );
  const currentMonth = Number(
    currentParts.find(({ type }) => type === 'month')?.value,
  );
  const currentDay = Number(
    currentParts.find(({ type }) => type === 'day')?.value,
  );
  const birthYear = dateOfBirth.getUTCFullYear();
  const birthMonth = dateOfBirth.getUTCMonth() + 1;
  const birthDay = dateOfBirth.getUTCDate();
  return (
    currentYear -
    birthYear -
    (currentMonth < birthMonth ||
    (currentMonth === birthMonth && currentDay < birthDay)
      ? 1
      : 0)
  );
}
