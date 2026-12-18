import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { consoleSignedIn } from "@/app/_server/console-page";
import { AuthCard } from "@/components/auth/auth-card";
import { AuthShell } from "@/components/auth/auth-shell";

export const metadata: Metadata = { title: "Log in" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await consoleSignedIn()) redirect(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
  return (
    <AuthShell>
      <AuthCard mode="login" next={next} />
    </AuthShell>
  );
}
