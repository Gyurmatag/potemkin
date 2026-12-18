import type { Metadata } from "next";
import Link from "next/link";
import { FacadeMark } from "@/components/brand-mark";
import { LoginForm } from "@/components/login-form";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <main className="relative isolate grid min-h-[calc(100dvh-var(--header-h))] place-items-center overflow-hidden px-5 py-16">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="orb orb-village absolute -top-40 -left-40 size-[28rem] opacity-25 blur-2xl" />
        <div className="orb orb-chain absolute -right-32 -bottom-48 size-[26rem] opacity-20 blur-2xl" />
      </div>
      <section aria-labelledby="login-title" className="hero-frame flex w-full max-w-[26rem] flex-col gap-8 rounded-[28px] px-8 pt-10 pb-8">
        <div className="flex flex-col items-center gap-5 text-center">
          <FacadeMark className="size-10" />
          <div className="flex flex-col gap-2">
            <h1 id="login-title" className="display text-[2rem] leading-[1.1]">
              Welcome back
            </h1>
            <p className="text-[0.9375rem] text-muted-foreground">Log in to your Potemkin console.</p>
          </div>
        </div>
        <LoginForm next={next} />
        <p className="text-center text-[0.8125rem] text-muted-foreground">
          New here?{" "}
          <Link href="/#install" className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
            See how to install Potemkin
          </Link>
        </p>
      </section>
    </main>
  );
}
