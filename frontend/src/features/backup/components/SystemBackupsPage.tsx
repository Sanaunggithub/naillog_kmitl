import {
  AdminSidebar,
  type AdminNavItem,
} from "@/components/layouts/admin-sidebar";
import { SYSTEM_BACKUPS } from "@/features/backup/data/system-backups";

const NAV_ITEMS: AdminNavItem[] = [
  { label: "Hospitals", href: "/system-admin/hospitals", icon: "hospitals" },
  {
    label: "Users & admin roles",
    href: "/system-admin/users",
    icon: "roles",
  },
  { label: "Invitations", href: "/system-admin/invitations", icon: "mail" },
  { label: "Backups", href: "/system-admin/backups", icon: "backups" },
  { label: "Audit log", href: "/system-admin/audit-log", icon: "audit" },
];

const SUMMARY_CARDS = [
  { label: "Last successful backup", value: "27 Oct 2026, 02:41" },
  { label: "Next scheduled", value: "28 Oct 2026, 02:00" },
  { label: "Latest backup size", value: "412 GB" },
  { label: "Retention", value: "30 daily · 12 monthly" },
];

function BackupIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-[14px]"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.7"
      viewBox="0 0 24 24"
    >
      <ellipse cx="12" cy="5" rx="8" ry="3" />
      <path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
    </svg>
  );
}

export default function SystemBackupsPage() {
  return (
    <div className="flex min-h-screen bg-[#faf8f5] max-md:flex-col">
      <AdminSidebar
        activeHref="/system-admin/backups"
        navItems={NAV_ITEMS}
        profileEmail="thanawat@naillog.app"
        profileInitials="TK"
        profileName="Thanawat Klaisi"
        sectionLabel="System admin"
        workspaceName="Naillog platform"
      />

      <main className="min-w-0 flex-1 px-[26px] pb-10 pt-[27px] max-md:px-4 max-md:pt-5">
        <header className="flex items-start justify-between gap-5">
          <div>
            <h1 className="text-[22px] font-semibold leading-[1.2] tracking-[-0.025em] text-[#211b17]">
              Backups
            </h1>
            <p className="mt-[4px] text-[12px] text-[#716a65]">
              Database and photo storage · automatic daily at 02:00
            </p>
          </div>
          <button
            className="inline-flex h-[38px] shrink-0 items-center gap-[8px] rounded-[11px] bg-[#c75100] px-[16px] text-[11px] font-semibold text-white transition hover:bg-[#ae4700] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c75100] active:bg-[#963d00]"
            type="button"
          >
            <BackupIcon />
            Back up now
          </button>
        </header>

        <section
          aria-label="Backup summary"
          className="mt-[14px] grid grid-cols-4 gap-[10px] max-lg:grid-cols-2 max-sm:grid-cols-1"
        >
          {SUMMARY_CARDS.map((card) => (
            <article
              className="flex min-h-[70px] flex-col justify-center rounded-[13px] border border-[#e5dfdb] bg-white px-[14px] py-[10px]"
              key={card.label}
            >
              <h2 className="text-[10px] leading-[1.3] text-[#756d67]">
                {card.label}
              </h2>
              <p className="mt-[4px] text-[15px] font-semibold leading-[1.2] tracking-[-0.015em] text-[#211b17]">
                {card.value}
              </p>
            </article>
          ))}
        </section>

        <div className="mt-[14px] overflow-x-auto rounded-[13px] border border-[#e5dfdb] bg-white">
          <table className="w-full min-w-[790px] border-collapse text-left">
            <thead>
              <tr className="h-[35px] border-b border-[#e5dfdb] text-[9px] font-semibold uppercase tracking-[0.08em] text-[#756d67]">
                <th className="w-[21%] px-[13px]">Started</th>
                <th className="w-[14%] px-[13px]">Type</th>
                <th className="w-[18%] px-[13px]">Started by</th>
                <th className="w-[14%] px-[13px]">Duration</th>
                <th className="w-[11%] px-[13px]">Size</th>
                <th className="w-[22%] px-[13px]">Status</th>
              </tr>
            </thead>
            <tbody>
              {SYSTEM_BACKUPS.map((backup) => (
                <tr
                  className="h-[41px] border-b border-[#e5dfdb] last:border-b-0"
                  key={backup.started}
                >
                  <td className="px-[13px] text-[11px] text-[#211b17]">
                    {backup.started}
                  </td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">
                    {backup.type}
                  </td>
                  <td className="px-[13px] text-[11px] text-[#211b17]">
                    {backup.startedBy}
                  </td>
                  <td className="px-[13px] text-[11px] text-[#827a74]">
                    {backup.duration}
                  </td>
                  <td className="px-[13px] text-[11px] text-[#827a74]">
                    {backup.size}
                  </td>
                  <td className="px-[13px]">
                    <span
                      className={`rounded-full px-[9px] py-[3px] text-[9px] font-semibold ${
                        backup.status === "Completed"
                          ? "bg-[#e3f4e4] text-[#278044]"
                          : "bg-[#ffe8e6] text-[#c4342b]"
                      }`}
                    >
                      {backup.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="mt-[11px] text-[9px] text-[#827a74]">
          Restoring from a backup is done by the hosting team on a written
          request from a system admin.
        </p>
      </main>
    </div>
  );
}
