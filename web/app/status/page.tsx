import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { StatusBoard } from "@/components/status-board";
import { SignOutButton } from "@/components/sign-out-button";
import { configuredRoute } from "@/lib/ai/model";
import { currentSession } from "@/lib/session";

export const metadata: Metadata = { title: "Status" };
export const dynamic = "force-dynamic";

export default async function StatusPage() {
  const session = await currentSession();
  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-3 px-5 pt-5 pb-6 sm:px-6">
      <PageHeader title="Status" description="Every row is a live call to the system it names." actions={session ? <SignOutButton /> : null} />
      <StatusBoard signedIn={session !== null} aiRoute={configuredRoute()} />
    </main>
  );
}
