import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { consoleSignedIn, langfuseSessionUrl } from "@/app/_server/console-page";
import { SessionDetail } from "@/components/theater/session-detail";
import { SessionIdParam } from "@/lib/types";

export const metadata: Metadata = { title: "Session" };
export const dynamic = "force-dynamic";

/** One session: full timeline, the signals with their reasons, its village, canary and generated pages. */
export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await consoleSignedIn())) redirect(`/login?next=${encodeURIComponent(`/sessions/${id}`)}`);
  if (!SessionIdParam.safeParse(id).success) notFound();
  return <SessionDetail sessionId={id} langfuseUrl={langfuseSessionUrl(id)} />;
}
