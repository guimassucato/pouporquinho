import { safeNextPath } from "@/lib/safe-redirect";
import { LoginForm } from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { next } = await searchParams;
  const safeNext = safeNextPath(next, "");
  return <LoginForm next={safeNext || undefined} />;
}
