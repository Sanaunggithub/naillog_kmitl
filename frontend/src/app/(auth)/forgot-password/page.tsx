import ForgotPasswordPage from "@/features/auth/components/ForgotPasswordPage";
import { parsePasswordResetOrigin } from "@/features/auth/password-reset-origin";

export default async function ForgotPasswordRoute({
  searchParams,
}: {
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const { from } = await searchParams;
  return <ForgotPasswordPage origin={parsePasswordResetOrigin(from)} />;
}
