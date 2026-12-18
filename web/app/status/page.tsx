import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { StatusBoard } from "@/components/status-board";
import { configuredRoute } from "@/lib/ai/model";
import { currentUser } from "@/lib/auth-user";

export const metadata: Metadata = { title: "Status" };
export const dynamic = "force-dynamic";

export default async function StatusPage() {
  const session = await currentUser();
  // The header carries Sign out; this page only needs to know whether the viewer is signed in.
  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-5 pt-8 pb-12 sm:px-8">
      <PageHeader title="Status" description="Every row is a live call to the system it names." />
      <StatusBoard signedIn={session !== null} operator={session?.via === "passcode"} aiRoute={configuredRoute()} />
    </main>
  );
}
