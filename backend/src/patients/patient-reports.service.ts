import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import type { Request } from 'express';
import { join } from 'node:path';
import type { AuthContext } from '../auth/auth.types';
import { AuditAction, AuditItemType } from '../audit/audit.constants';
import { buildAuditContext } from '../audit/audit-context';
import { AuditService } from '../audit/audit.service';
import { ConsentService } from '../consent/consent.service';
import { StorageService } from '../media/storage.service';
import { PrismaService } from '../prisma/prisma.service';
import type { PatientReportQueryDto } from './dto/patient-report-query.dto';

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
