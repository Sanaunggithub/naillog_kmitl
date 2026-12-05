export type SystemBackup = {
  started: string;
  type: "Scheduled" | "On demand" | "Monthly";
  startedBy: string;
  duration: string;
  size: string;
  status: "Completed" | "Failed · retried";
};

export const SYSTEM_BACKUPS: SystemBackup[] = [
  {
    started: "27 Oct 2026, 02:00",
    type: "Scheduled",
    startedBy: "System",
    duration: "41 min",
    size: "412 GB",
    status: "Completed",
  },
  {
    started: "26 Oct 2026, 02:00",
    type: "Scheduled",
    startedBy: "System",
    duration: "39 min",
    size: "411 GB",
    status: "Completed",
  },
  {
    started: "25 Oct 2026, 15:12",
    type: "On demand",
    startedBy: "Siriporn Mekhala",
    duration: "40 min",
    size: "410 GB",
    status: "Completed",
  },
  {
    started: "25 Oct 2026, 02:00",
    type: "Scheduled",
    startedBy: "System",
    duration: "—",
    size: "—",
    status: "Failed · retried",
  },
  {
    started: "24 Oct 2026, 02:00",
    type: "Scheduled",
    startedBy: "System",
    duration: "38 min",
    size: "409 GB",
    status: "Completed",
  },
  {
    started: "1 Oct 2026, 02:00",
    type: "Monthly",
    startedBy: "System",
    duration: "37 min",
    size: "396 GB",
    status: "Completed",
  },
];
