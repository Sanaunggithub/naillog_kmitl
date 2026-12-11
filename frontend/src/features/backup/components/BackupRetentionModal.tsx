"use client";

import { useState } from "react";
import type { BackupRetentionInput, BackupRetentionPolicies } from "@/features/backup/api/system-backups";
import { BackupDialog } from "@/features/backup/components/BackupDialog";

interface BackupRetentionModalProps {
  current: BackupRetentionPolicies;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (input: BackupRetentionInput) => void;
}

// Matches UpdateBackupRetentionDto: integers from 1 to 3650.
const MIN_KEEP = 1;
const MAX_KEEP = 3650;

function parseKeepCount(value: string): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const count = Number(value);
  return count >= MIN_KEEP && count <= MAX_KEEP ? count : null;
}

const FIELD_CLASS =
  "h-[41px] w-full rounded-[9px] border border-[#e4dfdb] bg-white px-[12px] text-[12px] text-[#211b17] outline-none transition focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15";

export default function BackupRetentionModal({ current, submitting, error, onClose, onSubmit }: BackupRetentionModalProps) {
  const [daily, setDaily] = useState(String(current.daily.keepCount));
  const [monthly, setMonthly] = useState(String(current.monthly.keepCount));
  const [validation, setValidation] = useState<string | null>(null);

  return (
    <BackupDialog
      closeDisabled={submitting}
      description="Older backups beyond these counts are deleted automatically."
      onClose={onClose}
      title="Backup retention"
      titleId="backup-retention-title"
    >
      <form
        className="mt-[16px]"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const dailyCount = parseKeepCount(daily);
          const monthlyCount = parseKeepCount(monthly);
          if (dailyCount === null || monthlyCount === null) {
            setValidation(`Enter whole numbers from ${MIN_KEEP} to ${MAX_KEEP}.`);
            return;
          }
          setValidation(null);
          onSubmit({ daily: dailyCount, monthly: monthlyCount });
        }}
      >
        <div className="grid grid-cols-2 gap-[12px] max-sm:grid-cols-1">
          <label className="block">
            <span className="mb-[7px] block text-[11px] font-semibold text-[#625b56]">Daily backups to keep</span>
            <input className={FIELD_CLASS} inputMode="numeric" max={MAX_KEEP} min={MIN_KEEP} onChange={(event) => setDaily(event.target.value)} type="number" value={daily} />
          </label>
          <label className="block">
            <span className="mb-[7px] block text-[11px] font-semibold text-[#625b56]">Monthly backups to keep</span>
            <input className={FIELD_CLASS} inputMode="numeric" max={MAX_KEEP} min={MIN_KEEP} onChange={(event) => setMonthly(event.target.value)} type="number" value={monthly} />
          </label>
        </div>
        {(validation ?? error) && <p className="mt-4 text-sm text-red-700" role="alert">{validation ?? error}</p>}
        <div className="mt-[24px] flex justify-end gap-[8px]">
          <button className="h-[39px] rounded-[10px] border border-[#e4dfdb] bg-white px-[16px] text-[11px] font-semibold text-[#211b17] transition hover:bg-[#f7f4f1]" disabled={submitting} onClick={onClose} type="button">
            Cancel
          </button>
          <button className="h-[39px] rounded-[10px] bg-[#c75100] px-[16px] text-[11px] font-semibold text-white transition hover:bg-[#ae4700] disabled:cursor-not-allowed disabled:opacity-50" disabled={submitting} type="submit">
            {submitting ? "Saving..." : "Save retention"}
          </button>
        </div>
      </form>
    </BackupDialog>
  );
}
