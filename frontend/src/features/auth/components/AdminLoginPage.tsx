export default function HospitalAdminLoginPage() {
  return (
    <main className="min-h-screen bg-[#faf8f5] md:grid md:grid-cols-[40.75%_1fr]">
      <section
        aria-label="About Naillog"
        className="flex min-h-[390px] flex-col justify-between bg-[#211a15] px-8 py-8 text-white sm:px-12 sm:py-11 md:min-h-screen"
      >
        <a
          aria-label="Naillog home"
          className="inline-flex w-fit items-center gap-2.5 text-[17px] font-semibold tracking-[-0.03em]"
          href="/"
        >
          <span
            aria-hidden="true"
            className="flex size-7 items-center justify-center rounded-[9px] bg-[#e76c28]"
          >
            <span className="size-2 rounded-full bg-white" />
          </span>
          Naillog
        </a>

        <div className="max-w-[440px] py-10 md:py-0">
          <p className="mb-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#f29a6d]">
            Hospital admin
          </p>
          <h1 className="text-[30px] font-semibold leading-[1.2] tracking-[-0.025em] sm:text-[32px]">
            Manage your hospital’s people and records
          </h1>
          <p className="mt-4 max-w-[410px] text-[14px] leading-[1.55] text-[#c8c0bb]">
            Invite doctors and staff, manage their roles, and look after your
            hospital&apos;s patient records. Every change is recorded in the
            audit log.
          </p>
        </div>

        <p className="text-[11px] text-[#a69d97]">admin.naillog.app</p>
      </section>

      <section
        aria-labelledby="login-title"
        className="flex min-h-[560px] items-center justify-center px-6 py-16 sm:px-10 md:min-h-screen"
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
      </section>
    </main>
  );
}
