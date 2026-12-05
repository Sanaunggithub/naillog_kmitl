"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { INVITATION_ACCOUNT } from "@/features/auth/data/invitation-account";

const GENDER_OPTIONS = ["Male", "Female", "Other"] as const;

function BrandMark() {
  return (
    <div className="inline-flex items-center gap-[12px]" aria-label="Naillog">
      <span className="flex size-[44px] items-center justify-center rounded-[14px] bg-[#f45b0a]">
        <span className="size-[11px] rounded-full bg-white" />
      </span>
      <span className="text-[27px] font-bold tracking-[-0.04em] text-[#211b17]">
        Naillog
      </span>
    </div>
  );
}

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

type FieldProps = {
  id: string;
  label: ReactNode;
  value: string;
  placeholder?: string;
  required?: boolean;
  onChange: (value: string) => void;
  type?: "email" | "text";
};

function TextField({
  id,
  label,
  value,
  placeholder,
  required = false,
  onChange,
  type = "text",
}: FieldProps) {
  return (
    <label className="block" htmlFor={id}>
      <span className="mb-[8px] block text-[14px] font-semibold text-[#625b56] sm:text-[15px]">
        {label}
      </span>
      <input
        className="h-[60px] w-full rounded-[16px] border border-[#e4dfdb] bg-white px-[17px] text-[16px] text-[#211b17] outline-none transition placeholder:text-[#aaa39d] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15 sm:h-[62px]"
        id={id}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        required={required}
        type={type}
        value={value}
      />
    </label>
  );
}

export default function InvitationAccountPage() {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [title, setTitle] = useState("");
  const [gender, setGender] = useState<string | null>(null);
  const [licenseNumber, setLicenseNumber] = useState("");
  const [email, setEmail] = useState(INVITATION_ACCOUNT.email);

  const canCreateAccount =
    firstName.trim().length > 0 &&
    lastName.trim().length > 0 &&
    email.trim().length > 0;

  return (
    <main className="min-h-screen bg-[#faf8f5]">
      <div className="mx-auto min-h-screen w-full max-w-[900px] px-5 pb-[128px] pt-[30px] sm:px-[30px] sm:pt-[34px] md:px-10 md:pb-10 lg:px-12 lg:pt-[40px]">
        <header>
          <BrandMark />
        </header>

        <aside className="mt-[24px] flex items-start gap-[17px] rounded-[20px] bg-[#fde9e1] px-[17px] py-[17px] sm:mt-[26px] sm:gap-[19px] sm:px-[21px] sm:py-[20px]">
          <span className="flex size-[52px] shrink-0 items-center justify-center rounded-[16px] bg-[#d64c00] text-white sm:size-[56px]">
            <InvitationIcon />
          </span>
          <p className="pt-[1px] text-[15px] leading-[1.55] text-[#625b56] sm:text-[17px]">
            <strong className="font-semibold text-[#211b17]">
              {INVITATION_ACCOUNT.invitedBy}
            </strong>{" "}
            ({INVITATION_ACCOUNT.inviterRole}) invited you to join{" "}
            <strong className="font-semibold text-[#211b17]">
              {INVITATION_ACCOUNT.hospitalName}
            </strong>{" "}
            as a{" "}
            <strong className="font-semibold text-[#211b17]">
              {INVITATION_ACCOUNT.role}
            </strong>
            .
          </p>
        </aside>

        <section className="mt-[29px] sm:mt-[32px]">
          <h1 className="text-[32px] font-semibold leading-[1.18] tracking-[-0.035em] text-[#211b17] sm:text-[36px]">
            Create your account
          </h1>
          <p className="mt-[9px] text-[15px] leading-[1.5] text-[#716a65] sm:text-[17px]">
            You&apos;ll use this account at every hospital you join.
          </p>
        </section>

        <form
          id="create-account-form"
          className="mt-[28px] space-y-[24px] sm:mt-[31px] sm:space-y-[26px]"
          onSubmit={(event) => event.preventDefault()}
        >
          <section aria-labelledby="about-you-heading">
            <h2
              className="mb-[15px] text-[13px] font-bold uppercase tracking-[0.1em] text-[#827a74]"
              id="about-you-heading"
            >
              About you
            </h2>

            <div className="grid grid-cols-2 gap-[12px] sm:gap-[15px]">
              <TextField
                id="first-name"
                label="First name"
                onChange={setFirstName}
                placeholder="First name"
                required
                value={firstName}
              />
              <TextField
                id="last-name"
                label="Last name"
                onChange={setLastName}
                placeholder="Last name"
                required
                value={lastName}
              />
            </div>

            <div className="mt-[20px]">
              <TextField
                id="title"
                label={
                  <>
                    Title <span className="font-normal">(optional)</span>
                  </>
                }
                onChange={setTitle}
                placeholder="e.g. Dr., Assoc. Prof."
                value={title}
              />
            </div>

            <fieldset className="mt-[20px]">
              <legend className="mb-[8px] text-[14px] font-semibold text-[#625b56] sm:text-[15px]">
                Gender <span className="font-normal">(optional)</span>
              </legend>
              <div className="grid grid-cols-3 gap-[8px] sm:gap-[10px]">
                {GENDER_OPTIONS.map((option) => {
                  const isSelected = gender === option;

                  return (
                    <button
                      aria-pressed={isSelected}
                      className={`h-[58px] rounded-[15px] border text-[15px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:h-[62px] ${
                        isSelected
                          ? "border-[#d64c00] bg-[#fff4ee] text-[#c44700]"
                          : "border-[#e4dfdb] bg-white text-[#625b56] hover:border-[#cfc7c1]"
                      }`}
                      key={option}
                      onClick={() => setGender(isSelected ? null : option)}
                      type="button"
                    >
                      {option}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div className="mt-[20px]">
              <TextField
                id="medical-license"
                label={
                  <>
                    Medical license number{" "}
                    <span className="font-normal">(optional)</span>
                  </>
                }
                onChange={setLicenseNumber}
                placeholder="e.g. 12345"
                value={licenseNumber}
              />
              <p className="mt-[8px] text-[13px] leading-[1.45] text-[#827a74]">
                Lets you log in with your license number.
              </p>
            </div>
          </section>

          <section aria-labelledby="contact-heading">
            <h2
              className="mb-[15px] text-[13px] font-bold uppercase tracking-[0.1em] text-[#827a74]"
              id="contact-heading"
            >
              Contact
            </h2>
            <TextField
              id="invitation-email"
              label={`Email at ${INVITATION_ACCOUNT.hospitalName}`}
              onChange={setEmail}
              required
              type="email"
              value={email}
            />
            <p className="mt-[8px] text-[13px] leading-[1.45] text-[#827a74]">
              From your invitation. You can change it.
            </p>
          </section>

          <div className="hidden md:block">
            <button
              className="h-[60px] w-full rounded-[16px] bg-[#d94b00] px-5 text-[16px] font-semibold text-white shadow-[0_8px_16px_rgba(181,66,0,0.14)] transition hover:bg-[#c94300] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#c75100] disabled:cursor-not-allowed disabled:border disabled:border-[#e5dfdb] disabled:bg-[#faf8f5] disabled:text-[#827a74] disabled:shadow-none"
              disabled={!canCreateAccount}
              type="submit"
            >
              Create account and join
            </button>
          </div>
        </form>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-[#e5dfdb] bg-white/95 px-5 py-[17px] backdrop-blur md:hidden">
        <button
          className="mx-auto h-[62px] w-full max-w-[920px] rounded-[18px] bg-[#d94b00] px-5 text-[16px] font-semibold text-white shadow-[0_8px_16px_rgba(181,66,0,0.14)] transition hover:bg-[#c94300] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#c75100] disabled:cursor-not-allowed disabled:border disabled:border-[#e5dfdb] disabled:bg-[#faf8f5] disabled:text-[#827a74] disabled:shadow-none"
          disabled={!canCreateAccount}
          form="create-account-form"
          type="submit"
        >
          Create account and join
        </button>
      </div>
    </main>
  );
}
