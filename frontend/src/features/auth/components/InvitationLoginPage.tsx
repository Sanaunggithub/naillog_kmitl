"use client";

import Link from "next/link";
import { useState } from "react";
import InvitationHeader from "@/features/auth/components/InvitationHeader";
import { INVITATION_ACCOUNT } from "@/features/auth/data/invitation-account";

export default function InvitationLoginPage() {
  const [identity, setIdentity] = useState(INVITATION_ACCOUNT.email);

  return (
    <main className="min-h-screen bg-[#faf8f5]">
      <div className="mx-auto min-h-screen w-full max-w-[840px] px-5 pb-[140px] pt-[30px] sm:px-[30px] sm:pt-[34px] md:px-10 md:pb-10 lg:px-12 lg:pt-[40px]">
        <InvitationHeader />

        <section className="mt-[29px] sm:mt-[32px]">
          <h1 className="text-[32px] font-semibold leading-[1.18] tracking-[-0.035em] text-[#211b17] sm:text-[36px]">
            Log in to accept
          </h1>
          <p className="mt-[9px] text-[15px] leading-[1.55] text-[#716a65] sm:text-[17px]">
            You already have a Naillog account. Log in and we&apos;ll add{" "}
            {INVITATION_ACCOUNT.hospitalName} to it.
          </p>
        </section>

        <form
          className="mt-[27px] sm:mt-[30px]"
          id="invitation-login-form"
          onSubmit={(event) => event.preventDefault()}
        >
          <div>
            <label
              className="mb-[8px] block text-[14px] font-semibold text-[#625b56] sm:text-[15px]"
              htmlFor="invitation-login-identity"
            >
              Email, national ID / passport, or license no.
            </label>
            <input
              autoComplete="username"
              className="h-[66px] w-full rounded-[16px] border border-[#e4dfdb] bg-white px-[18px] text-[16px] text-[#211b17] outline-none transition placeholder:text-[#aaa39d] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15 sm:h-[70px]"
              id="invitation-login-identity"
              name="identity"
              onChange={(event) => setIdentity(event.target.value)}
              required
              value={identity}
            />
          </div>

          <div className="mt-[22px]">
            <label
              className="mb-[8px] block text-[14px] font-semibold text-[#625b56] sm:text-[15px]"
              htmlFor="invitation-login-password"
            >
              Password
            </label>
            <input
              autoComplete="current-password"
              className="h-[66px] w-full rounded-[16px] border border-[#e4dfdb] bg-white px-[18px] text-[16px] text-[#211b17] outline-none transition placeholder:text-[#aaa39d] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15 sm:h-[70px]"
              id="invitation-login-password"
              name="password"
              placeholder="Your password"
              required
              type="password"
            />
          </div>

          <div className="mt-[36px] text-center">
            <Link
              className="text-[15px] font-semibold text-[#d64c00] transition hover:text-[#ae3e00] focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:text-[16px]"
              href="/accept-invitation"
            >
              I&apos;m new to Naillog
            </Link>
          </div>

          <div className="mt-[34px] hidden md:block">
            <button
              className="h-[60px] w-full rounded-[16px] bg-[#d94b00] px-5 text-[16px] font-semibold text-white shadow-[0_8px_16px_rgba(181,66,0,0.14)] transition hover:bg-[#c94300] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#c75100] active:translate-y-px active:bg-[#b83d00]"
              type="submit"
            >
              Log in
            </button>
          </div>
        </form>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-[#e5dfdb] bg-white/95 px-5 py-[21px] backdrop-blur md:hidden">
        <button
          className="mx-auto h-[72px] w-full max-w-[840px] rounded-[20px] bg-[#d94b00] px-5 text-[17px] font-semibold text-white shadow-[0_8px_16px_rgba(181,66,0,0.14)] transition hover:bg-[#c94300] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#c75100] active:translate-y-px active:bg-[#b83d00]"
          form="invitation-login-form"
          type="submit"
        >
          Log in
        </button>
      </div>
    </main>
  );
}
