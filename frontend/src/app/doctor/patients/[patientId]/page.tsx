import { notFound } from "next/navigation";
import PatientProfilePage from "@/features/patients/components/PatientProfilePage";
import { getClinicalPatient } from "@/features/patients/data/clinical-patients";
import { getClinicalPatientProfile } from "@/features/patients/data/clinical-patient-profiles";
import {
  getPatientPhotoLogs,
  getPhotosForLog,
} from "@/features/photo-logs/data/patient-photo-logs";

export default async function PatientProfileRoute({
  params,
}: {
  params: Promise<{ patientId: string }>;
}) {
  const { patientId } = await params;
  const patient = getClinicalPatient(patientId);
  if (!patient) notFound();

  const logs = getPatientPhotoLogs(patient.id);
  const lastLog = logs[0];
  const lastVisit = lastLog
    ? new Intl.DateTimeFormat("en-US", {
        day: "numeric",
        month: "short",
      }).format(new Date(`${lastLog.date}T12:00:00`))
    : patient.lastVisit.split(",")[0] ?? "—";

  return (
    <PatientProfilePage
      patient={patient}
      profile={getClinicalPatientProfile(patient.id)}
      stats={{
        logCount: logs.length,
        photoCount: logs.reduce(
          (total, log) => total + getPhotosForLog(log.id).length,
          0,
        ),
        lastVisit,
      }}
    />
  );
}
