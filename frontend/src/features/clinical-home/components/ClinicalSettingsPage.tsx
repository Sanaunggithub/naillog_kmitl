import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import ClinicalBottomNavigation from "@/features/clinical-home/components/ClinicalBottomNavigation";
import {
  CLINICAL_SETTINGS_HOSPITALS,
  CLINICAL_SETTINGS_PROFILE,
  CLINICAL_SETTINGS_TAGS,
} from "@/features/clinical-home/data/clinical-settings";
import { CLINICAL_HOME_PROFILE } from "@/features/clinical-home/data/clinical-home";

function ProfileDetail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-5 border-t border-[#e5dfdb] py-[11px] text-[14px] sm:text-[15px]">
      <span className="text-[#716a65]">{label}</span>
      <span className="text-right font-medium text-[#211b17]">{value}</span>
    </div>
  );
}

function HospitalCard({
  email,
  isCurrent,
  name,
  roles,
}: {
  email: string;
  isCurrent: boolean;
  name: string;
  roles: string[];
}) {
  return (
    <article
      className={`rounded-[20px] border bg-white p-[16px] sm:p-[18px] ${
        isCurrent
          ? "border-[#f45b0a] ring-2 ring-[#f45b0a]/15"
          : "border-[#e5dfdb]"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[15px] font-semibold leading-[1.35] text-[#211b17] sm:text-[16px]">
          {name}
        </h3>
        {isCurrent && (
          <span className="shrink-0 rounded-full bg-[#d94b00] px-[10px] py-[4px] text-[10px] font-semibold leading-[1.2] text-white">
            Current
          </span>
        )}
      </div>

      <ul aria-label={`${name} roles`} className="mt-[8px] flex flex-wrap gap-[6px]">
        {roles.map((role) => (
          <li
            className="rounded-full bg-[#fde9e1] px-[10px] py-[4px] text-[11px] font-semibold leading-[1.2] text-[#c44700]"
            key={role}
          >
            {role}
          </li>
        ))}
      </ul>

      <div className="mt-[12px] flex items-center justify-between gap-3 border-t border-[#e5dfdb] pt-[12px]">
        <div className="flex min-w-0 items-center gap-[9px] text-[#716a65]">
          <ClinicalIcon className="size-[16px] shrink-0" name="mail" />
          <span className="truncate text-[13px] text-[#39332f] sm:text-[14px]">
            {email}
          </span>
        </div>
        <button
          className="shrink-0 px-[3px] py-[5px] text-[13px] font-semibold text-[#d94b00] transition hover:text-[#ae3e00] focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
          type="button"
        >
          Change
        </button>
      </div>
    </article>
  );
}

export default function ClinicalSettingsPage() {
  return (
    <main className="min-h-screen bg-[#faf8f5] pb-[106px] sm:pb-[112px]">
      <div className="mx-auto w-full max-w-[960px] px-6 pb-8 pt-[24px] sm:px-8 sm:pt-[30px] lg:px-12 lg:pt-[38px]">
        <h1 className="text-[26px] font-semibold leading-[1.2] tracking-[-0.03em] text-[#211b17] sm:text-[30px]">
          Settings
        </h1>

        <section
          aria-label="Profile"
          className="mt-[20px] rounded-[21px] border border-[#e5dfdb] bg-white p-[18px] sm:mt-[23px] sm:p-[21px]"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex size-[62px] items-center justify-center rounded-full bg-[#f45b0a] text-[18px] font-semibold text-white">
              {CLINICAL_HOME_PROFILE.initials}
            </div>
            <button
              className="inline-flex h-[37px] items-center gap-[7px] rounded-full bg-[#fde9e1] px-[13px] text-[13px] font-semibold text-[#d94b00] transition hover:bg-[#fbded2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
              type="button"
            >
              <ClinicalIcon className="size-[15px]" name="edit" />
              Edit
            </button>
          </div>

          <div className="mt-[12px]">
            <h2 className="text-[17px] font-semibold leading-[1.35] text-[#211b17] sm:text-[18px]">
              {CLINICAL_HOME_PROFILE.displayName}
            </h2>
            <p className="mt-[2px] text-[13px] leading-[1.4] text-[#716a65] sm:text-[14px]">
              Doctor at Bangkok Skin Hospital (current)
            </p>
          </div>

          <div className="mt-[11px]">
            <ProfileDetail
              label="Gender"
              value={CLINICAL_SETTINGS_PROFILE.gender}
            />
            <ProfileDetail
              label="Phone"
              value={CLINICAL_SETTINGS_PROFILE.phone}
            />
            <ProfileDetail
              label="Medical license no."
              value={CLINICAL_SETTINGS_PROFILE.medicalLicense}
            />
          </div>
          <p className="mt-[7px] text-[12px] leading-[1.45] text-[#918982]">
            These details are the same at all your hospitals.
          </p>
        </section>

        <section aria-labelledby="hospital-roles-heading" className="mt-[27px]">
          <h2
            className="mb-[11px] text-[12px] font-bold uppercase tracking-[0.1em] text-[#827a74]"
            id="hospital-roles-heading"
          >
            Hospitals &amp; roles
          </h2>
          <div className="grid gap-[11px] md:grid-cols-2 md:gap-[14px]">
            {CLINICAL_SETTINGS_HOSPITALS.map((hospital) => (
              <HospitalCard
                email={hospital.email}
                isCurrent={hospital.isCurrent}
                key={hospital.id}
                name={hospital.name}
                roles={hospital.roles}
              />
            ))}
          </div>
          <p className="mt-[11px] px-[2px] text-[12px] leading-[1.5] text-[#918982]">
            Roles are given by your hospital admin. To join another hospital,
            ask its admin for an invitation.
          </p>
        </section>

        <section
          aria-labelledby="my-tags-heading"
          className="mt-[20px] rounded-[19px] border border-[#e5dfdb] bg-white p-[16px] sm:p-[18px]"
        >
          <div className="flex items-center gap-[13px]">
            <span className="flex size-[42px] shrink-0 items-center justify-center rounded-[13px] bg-[#fde9e1] text-[#d94b00]">
              <ClinicalIcon className="size-[18px]" name="tag" />
            </span>
            <div className="min-w-0 flex-1">
              <h2
                className="text-[15px] font-semibold text-[#211b17]"
                id="my-tags-heading"
              >
                My tags
              </h2>
              <p className="mt-[2px] text-[12px] text-[#716a65]">
                Personal tags for organizing patient records
              </p>
            </div>
            <span className="shrink-0 text-[12px] font-medium text-[#716a65]">
              {CLINICAL_SETTINGS_TAGS.length} tags
            </span>
          </div>
          <ul className="mt-[13px] flex flex-wrap gap-[6px]">
            {CLINICAL_SETTINGS_TAGS.map((tag) => (
              <li
                className="rounded-full bg-[#fde9e1] px-[10px] py-[5px] text-[11px] font-semibold text-[#c44700]"
                key={tag}
              >
                {tag}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <ClinicalBottomNavigation active="settings" />
    </main>
  );
}
