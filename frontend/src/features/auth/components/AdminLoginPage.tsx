import AuthSplitLayout from "@/features/auth/components/AuthSplitLayout";

export default function HospitalAdminLoginPage() {
  return (
    <AuthSplitLayout
      description="Invite doctors and staff, manage their roles, and look after your hospital's patient records. Every change is recorded in the audit log."
      domain="admin.naillog.app"
      eyebrow="Hospital admin"
      headline="Manage your hospital’s people and records"
    >
      <div className="w-full max-w-[376px]">
        <header className="mb-6">
          <h2
            className="text-[24px] font-semibold leading-tight tracking-[-0.025em]"
            id="login-title"
          >
            Hospital Admin Log In
          </h2>
          <p className="mt-1 text-[12px] leading-[1.45] text-[#69625e]">
            Use an email on your account, or your national ID / passport
            number.
          </p>
        </header>

        <form>
          <div className="mb-3.5">
            <label
              className="mb-1 block text-[11px] font-semibold text-[#625b56]"
              htmlFor="identity"
            >
              Email, or national ID / passport no.
            </label>
            <input
              autoComplete="username"
              className="h-[44px] w-full rounded-[10px] border border-[#e4dfdb] bg-white px-3 text-[12px] text-[#211b17] outline-none transition placeholder:text-[#85807c] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15"
              id="identity"
              name="identity"
              placeholder="name@hospital.org"
              required
            />
          </div>

          <div>
            <label
              className="mb-1 block text-[11px] font-semibold text-[#625b56]"
              htmlFor="password"
            >
              Password
            </label>
            <input
              autoComplete="current-password"
              className="h-[44px] w-full rounded-[10px] border border-[#e4dfdb] bg-white px-3 text-[12px] text-[#211b17] outline-none transition placeholder:text-[#85807c] focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15"
              id="password"
              name="password"
              placeholder="Your password"
              required
              type="password"
            />
          </div>

          <div className="mt-3 flex items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2.5 text-[12px] text-[#39332f]">
              <input
                className="size-[18px] cursor-pointer accent-[#c95708]"
                name="remember"
                type="checkbox"
              />
              Keep me logged in on this device
            </label>
            <button
              className="shrink-0 text-[12px] font-semibold text-[#c95708] hover:text-[#a84400] focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
              type="button"
            >
              Forgot password?
            </button>
          </div>

          <button
            className="mt-5 h-[46px] w-full rounded-[10px] bg-[#c75100] text-[13px] font-semibold text-white transition hover:bg-[#ae4700] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c75100] active:bg-[#963d00]"
            type="button"
          >
            Log in
          </button>
        </form>

        <p className="mx-auto mt-4 max-w-[370px] text-center text-[11px] leading-[1.5] text-[#89827d]">
          If you are an admin at several hospitals, you&apos;ll choose one
          next. Doctors and staff log in on the Naillog app.
        </p>
      </div>
    </AuthSplitLayout>
  );
}
