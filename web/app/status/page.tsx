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
    <main className="page-shell flex flex-col gap-10 py-12 sm:py-16">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">Status</h1>
          <p className="text-muted-foreground">Every row is a live call against production.</p>
        </div>
        {session ? <SignOutButton /> : null}
      </div>
      <StatusBoard signedIn={session !== null} aiRoute={configuredRoute()} />
    </main>
  );
}
