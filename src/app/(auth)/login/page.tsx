import { redirect } from "next/navigation";
import { AuthForm } from "@/components/shared/auth-form";
import { getAuthenticatedUser } from "@/modules/auth/session";

export default async function LoginPage() {
  const user = await getAuthenticatedUser();
  if (user) {
    redirect("/");
  }
  return <AuthForm mode="login" />;
}
