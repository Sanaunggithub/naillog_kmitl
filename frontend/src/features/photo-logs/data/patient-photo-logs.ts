import type {
  PhotoLogAreaId,
  PhotoLogMode,
} from "@/features/photo-logs/data/photo-log-creation";

export type PatientPhotoLogNote = {
  id: string;
  author: string;
  initials: string;
  role: string;
  time: string;
  text: string;
};

export type PatientPhotoLog = {
  id: string;
  patientId: string;
  date: string;
  dateLabel: string;
  day: string;
  month: string;
  time: string;
  clinician: string;
  note: string;
  notes: PatientPhotoLogNote[];
};

export type PatientLogPhoto = {
  id: string;
  logId: string;
  areaId: PhotoLogAreaId;
  digit: number;
  mode: PhotoLogMode;
  variant: number;
};

const PATIENT_ID = "somchai-ruangrit";

export const PATIENT_PHOTO_LOGS: PatientPhotoLog[] = [
  {
    id: "log-2026-09-03",
    patientId: PATIENT_ID,
    date: "2026-09-03",
    dateLabel: "Thu, 3 Sep 2026",
    day: "03",
    month: "SEP",
    time: "10:42",
    clinician: "Dr. Sermswan",
    note: "3-month follow-up. Yellow discoloration on right big toe receding from the tip; left big toe stable.",
    notes: [
      {
        id: "note-1",
        author: "Dr. Peerada Sermswan",
        initials: "PS",
        role: "Doctor",
        time: "10:58",
        text: "3-month follow-up. Yellow discoloration on right big toe receding from the tip; left big toe stable.",
      },
      {
        id: "note-2",
        author: "Wanida Chaiyasit",
        initials: "WC",
        role: "Hospital staff",
        time: "11:04",
        text: "Photos taken under clinic lighting. Dermoscope images for right big toe only.",
      },
      {
        id: "note-3",
        author: "Dr. Peerada Sermswan",
        initials: "PS",
        role: "Doctor",
        time: "11:12",
        text: "Continue current treatment and review at the next visit.",
      },
    ],
  },
  {
    id: "log-2026-07-30",
    patientId: PATIENT_ID,
    date: "2026-07-30",
    dateLabel: "Thu, 30 Jul 2026",
    day: "30",
    month: "JUL",
    time: "14:15",
    clinician: "Dr. Sermswan",
    note: "Mild improvement on right big toe. Continue current treatment, review in 5 weeks.",
    notes: [
      {
        id: "note-4",
        author: "Dr. Peerada Sermswan",
        initials: "PS",
        role: "Doctor",
        time: "14:31",
        text: "Mild improvement on right big toe. Continue current treatment, review in 5 weeks.",
      },
    ],
  },
  {
    id: "log-2026-06-18",
    patientId: PATIENT_ID,
    date: "2026-06-18",
    dateLabel: "Thu, 18 Jun 2026",
    day: "18",
    month: "JUN",
    time: "09:30",
    clinician: "Dr. Sermswan",
    note: "Nail thickening slightly reduced. No new lesions.",
    notes: [
      {
        id: "note-5",
        author: "Dr. Peerada Sermswan",
        initials: "PS",
        role: "Doctor",
        time: "09:44",
        text: "Nail thickening slightly reduced. No new lesions.",
      },
    ],
  },
  {
    id: "log-2026-05-07",
    patientId: PATIENT_ID,
    date: "2026-05-07",
    dateLabel: "Thu, 7 May 2026",
    day: "07",
    month: "MAY",
    time: "11:05",
    clinician: "Dr. Sermswan",
    note: "Started oral treatment 4 weeks ago. Early changes at proximal edge.",
    notes: [
      {
        id: "note-6",
        author: "Dr. Peerada Sermswan",
        initials: "PS",
        role: "Doctor",
        time: "11:19",
        text: "Started oral treatment 4 weeks ago. Early changes at proximal edge.",
      },
    ],
  },
  {
    id: "log-2026-03-26",
    patientId: PATIENT_ID,
    date: "2026-03-26",
    dateLabel: "Thu, 26 Mar 2026",
    day: "26",
    month: "MAR",
    time: "15:20",
    clinician: "Dr. Sermswan",
    note: "Culture result reviewed with patient. Continue treatment and monitor.",
    notes: [
      {
        id: "note-7",
        author: "Dr. Peerada Sermswan",
        initials: "PS",
        role: "Doctor",
        time: "15:36",
        text: "Culture result reviewed with patient. Continue treatment and monitor.",
      },
    ],
  },
  {
    id: "log-2026-02-12",
    patientId: PATIENT_ID,
    date: "2026-02-12",
    dateLabel: "Thu, 12 Feb 2026",
    day: "12",
    month: "FEB",
    time: "10:20",
    clinician: "Dr. Sermswan",
    note: "Baseline photos recorded before treatment.",
    notes: [
      {
        id: "note-8",
        author: "Dr. Peerada Sermswan",
        initials: "PS",
        role: "Doctor",
        time: "10:34",
        text: "Baseline photos recorded before treatment.",
      },
    ],
  },
];

export const PATIENT_LOG_PHOTOS: PatientLogPhoto[] = [
  { id: "p-01", logId: "log-2026-09-03", areaId: "right-foot", digit: 1, mode: "clinical", variant: 1 },
  { id: "p-02", logId: "log-2026-09-03", areaId: "right-foot", digit: 2, mode: "clinical", variant: 2 },
  { id: "p-03", logId: "log-2026-09-03", areaId: "right-foot", digit: 3, mode: "clinical", variant: 3 },
  { id: "p-04", logId: "log-2026-09-03", areaId: "left-foot", digit: 1, mode: "clinical", variant: 4 },
  { id: "p-05", logId: "log-2026-09-03", areaId: "right-foot", digit: 1, mode: "dermoscope", variant: 5 },
  { id: "p-06", logId: "log-2026-09-03", areaId: "left-foot", digit: 1, mode: "dermoscope", variant: 6 },
  { id: "p-07", logId: "log-2026-07-30", areaId: "right-foot", digit: 1, mode: "clinical", variant: 7 },
  { id: "p-08", logId: "log-2026-07-30", areaId: "right-foot", digit: 2, mode: "clinical", variant: 8 },
  { id: "p-09", logId: "log-2026-07-30", areaId: "left-foot", digit: 1, mode: "clinical", variant: 9 },
  { id: "p-10", logId: "log-2026-07-30", areaId: "right-foot", digit: 1, mode: "dermoscope", variant: 10 },
  { id: "p-11", logId: "log-2026-06-18", areaId: "right-foot", digit: 1, mode: "clinical", variant: 11 },
  { id: "p-12", logId: "log-2026-06-18", areaId: "right-foot", digit: 2, mode: "clinical", variant: 12 },
  { id: "p-13", logId: "log-2026-06-18", areaId: "right-foot", digit: 3, mode: "clinical", variant: 13 },
  { id: "p-14", logId: "log-2026-06-18", areaId: "left-foot", digit: 1, mode: "dermoscope", variant: 14 },
  { id: "p-15", logId: "log-2026-05-07", areaId: "right-foot", digit: 1, mode: "clinical", variant: 15 },
  { id: "p-16", logId: "log-2026-05-07", areaId: "right-foot", digit: 2, mode: "clinical", variant: 16 },
  { id: "p-17", logId: "log-2026-05-07", areaId: "left-foot", digit: 1, mode: "clinical", variant: 17 },
  { id: "p-18", logId: "log-2026-05-07", areaId: "right-foot", digit: 1, mode: "dermoscope", variant: 18 },
  { id: "p-19", logId: "log-2026-03-26", areaId: "right-foot", digit: 1, mode: "clinical", variant: 19 },
  { id: "p-20", logId: "log-2026-03-26", areaId: "right-foot", digit: 2, mode: "clinical", variant: 20 },
  { id: "p-21", logId: "log-2026-03-26", areaId: "right-foot", digit: 1, mode: "dermoscope", variant: 21 },
  { id: "p-22", logId: "log-2026-02-12", areaId: "right-foot", digit: 1, mode: "clinical", variant: 22 },
  { id: "p-23", logId: "log-2026-02-12", areaId: "right-foot", digit: 2, mode: "clinical", variant: 23 },
  { id: "p-24", logId: "log-2026-02-12", areaId: "left-foot", digit: 1, mode: "dermoscope", variant: 24 },
];

export function getPatientPhotoLogs(patientId: string) {
  return PATIENT_PHOTO_LOGS.filter((log) => log.patientId === patientId);
}

export function getPatientPhotoLog(patientId: string, logId: string) {
  return PATIENT_PHOTO_LOGS.find(
    (log) => log.patientId === patientId && log.id === logId,
  );
}

export function getPhotosForLog(logId: string) {
  return PATIENT_LOG_PHOTOS.filter((photo) => photo.logId === logId);
}

export function getPhotosForDigit(
  patientId: string,
  areaId: PhotoLogAreaId,
  digit: number,
) {
  const patientLogIds = new Set(
    getPatientPhotoLogs(patientId).map((log) => log.id),
  );
  return PATIENT_LOG_PHOTOS.filter(
    (photo) =>
      patientLogIds.has(photo.logId) &&
      photo.areaId === areaId &&
      photo.digit === digit,
  ).sort((first, second) => {
    const firstLog = getPatientPhotoLog(patientId, first.logId);
    const secondLog = getPatientPhotoLog(patientId, second.logId);
    return (secondLog?.date ?? "").localeCompare(firstLog?.date ?? "");
  });
}
