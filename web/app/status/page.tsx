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
    <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-8 px-5 py-8 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">Status</h1>
          <p className="text-muted-foreground">Every row is a live call against production.</p>
        </div>
        {session ? <SignOutButton /> : null}
      </div>
      <StatusBoard signedIn={session !== null} aiRoute={configuredRoute()} />
    </main>
  );
}
