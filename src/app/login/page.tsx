import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { AuthForm } from "@/components/auth-form";
import { ThemeToggle } from "@/components/theme-toggle";

export default async function LoginPage() {
  if (await getUser()) redirect("/");
  return (
    <main className="blueprint-grid relative flex min-h-dvh items-center justify-center p-4">
      <ThemeToggle className="absolute top-4 right-4" />
      <AuthForm />
    </main>
  );
}
