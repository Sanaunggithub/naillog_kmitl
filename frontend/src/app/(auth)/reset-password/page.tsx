import ResetPasswordPage from "@/features/auth/components/ResetPasswordPage";

export default async function ResetPasswordRoute({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  return <ResetPasswordPage token={typeof token === "string" ? token : ""} />;
}
