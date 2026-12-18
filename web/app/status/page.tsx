import type { Metadata } from "next";
import { StatusBoard } from "@/components/status-board";
import { SignOutButton } from "@/components/sign-out-button";
import { configuredRoute } from "@/lib/ai/model";
import { currentSession } from "@/lib/session";

export const metadata: Metadata = { title: "Status" };
export const dynamic = "force-dynamic";

export default async function StatusPage() {
  const session = await currentSession();
  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-5 pt-8 pb-10 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[2rem] leading-10 font-semibold tracking-[-0.025em] text-ink">Status</h1>
          <p className="text-[0.9375rem] leading-6 text-muted-foreground">Every row is a live call against production.</p>
        </div>
        {session ? <SignOutButton /> : null}
      </div>
      <StatusBoard signedIn={session !== null} aiRoute={configuredRoute()} />
    </main>
  );
}
