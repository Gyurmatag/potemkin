import { env } from "cloudflare:workers";
import type { Metadata } from "next";
import { FacadeMark } from "@/components/brand-mark";
import { LoginForm } from "@/components/login-form";

export const metadata: Metadata = { title: "Sign in" };

function binding(name: "TARGET_HOST" | "CHAIN_ID"): string | null {
  const value = (env as unknown as Record<string, unknown>)[name];
  return typeof value === "string" && value.length > 0 ? value : null;
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const target = binding("TARGET_HOST");
  const chain = binding("CHAIN_ID");
  return (
    <main className="page-shell grid min-h-[calc(100dvh-var(--header-h))] place-items-center py-16">
      <section aria-labelledby="login-title" className="hero-frame flex w-full max-w-[24rem] flex-col overflow-hidden rounded-lg">
        <div className="flex items-center justify-between gap-3 border-b border-line px-6 py-3">
          <span className="flex items-center gap-2 text-[0.875rem] font-semibold text-ink">
            <FacadeMark className="size-5" />
            Potemkin console
          </span>
          <span className="inline-flex h-5 items-center rounded-[5px] px-1.5 text-[0.6875rem] font-medium text-ink-2 shadow-[inset_0_0_0_1px_var(--line-strong)]">
            Restricted
          </span>
        </div>
        <div className="flex flex-col gap-5 px-6 py-6">
          <div className="flex flex-col gap-1">
            <h1 id="login-title" className="text-[1.25rem] leading-7 font-semibold tracking-[-0.02em] text-ink">
              Sign in
            </h1>
            <p className="text-[0.8125rem] text-muted-foreground">Enter the console passcode to open the Theater.</p>
          </div>
          <LoginForm next={next} />
        </div>
        {target || chain ? (
          <dl className="grid grid-cols-2 divide-x divide-line border-t border-line text-[0.6875rem]">
            {target ? (
              <div className="flex min-w-0 flex-col gap-0.5 px-6 py-2.5">
                <dt className="text-muted-foreground">Protected target</dt>
                <dd className="truncate font-mono text-ink-2">{target}</dd>
              </div>
            ) : null}
            {chain ? (
              <div className="flex min-w-0 flex-col gap-0.5 px-6 py-2.5">
                <dt className="text-muted-foreground">Chain</dt>
                <dd className="font-mono text-ink-2">Avalanche Fuji {chain}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}
      </section>
    </main>
  );
}
