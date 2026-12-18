import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { consoleSignedIn } from "@/app/_server/console-page";
import { AuthCard } from "@/components/auth/auth-card";
import { AuthShell } from "@/components/auth/auth-shell";

export const metadata: Metadata = { title: "Sign up" };
export const dynamic = "force-dynamic";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await consoleSignedIn()) redirect(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
  return (
    <AuthShell>
      <AuthCard mode="signup" next={next} />
    </AuthShell>
  );
}
