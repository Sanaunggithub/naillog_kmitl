import type { InvitationPreview } from "@/features/invitations/api/public-invitations";

function InvitationIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-[23px]"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      <rect height="16" rx="2" width="20" x="2" y="4" />
      <path d="m3 6 9 7 9-7" />
    </svg>
  );
}

export default function InvitationHeader({ invitation }: { invitation: InvitationPreview }) {
  return (
    <>
      <header>
        <div
          aria-label="Naillog"
          className="inline-flex items-center gap-[12px]"
        >
          <span className="flex size-[44px] items-center justify-center rounded-[14px] bg-[#f45b0a]">
            <span className="size-[11px] rounded-full bg-white" />
          </span>
          <span className="text-[27px] font-bold tracking-[-0.04em] text-[#211b17]">
            Naillog
          </span>
        </div>
      </header>

      <aside className="mt-[24px] flex items-start gap-[17px] rounded-[20px] bg-[#fde9e1] px-[17px] py-[17px] sm:mt-[26px] sm:gap-[19px] sm:px-[21px] sm:py-[20px]">
        <span className="flex size-[52px] shrink-0 items-center justify-center rounded-[16px] bg-[#d64c00] text-white sm:size-[56px]">
          <InvitationIcon />
        </span>
        <p className="pt-[1px] text-[15px] leading-[1.55] text-[#625b56] sm:text-[17px]">
          <strong className="font-semibold text-[#211b17]">
            {invitation.sender}
          </strong>{" "}invited you to join{" "}
          <strong className="font-semibold text-[#211b17]">
            {invitation.hospital ?? "Naillog"}
          </strong>{" "}
          as{" "}
          <strong className="font-semibold text-[#211b17]">
            {invitation.roles.map((role) => role.replaceAll("_", " ")).join(", ")}
          </strong>
          .<br />
          Expires {new Intl.DateTimeFormat("en-GB", {
            dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok",
          }).format(new Date(invitation.expiresAt))} (Bangkok time).
        </p>
      </aside>
    </>
  );
}
