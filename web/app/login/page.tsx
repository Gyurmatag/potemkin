import type { Metadata } from "next";
import { FacadeMark } from "@/components/brand-mark";
import { LoginForm } from "@/components/login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <main className="page-shell grid min-h-[calc(100dvh-3.5rem)] place-items-center py-16">
      <section aria-labelledby="login-title" className="hero-frame flex w-full max-w-sm flex-col gap-6 rounded-[1.25rem] px-6 py-7 sm:px-8 sm:py-8">
        <div className="flex flex-col items-start gap-4">
          <FacadeMark className="size-11" />
          <div className="flex flex-col gap-1.5">
            <h1 id="login-title" className="text-[1.375rem] leading-7 font-semibold tracking-[-0.02em] text-ink">
              Potemkin console
            </h1>
            <p className="text-sm text-muted-foreground">Enter the console passcode.</p>
          </div>
        </div>
        <LoginForm next={next} />
      </section>
    </main>
  );
}
