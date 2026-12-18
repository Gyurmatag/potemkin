import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { consoleSignedIn } from "@/app/_server/console-page";
import { FindingsView } from "@/components/theater/findings-view";

export const metadata: Metadata = { title: "Findings" };
export const dynamic = "force-dynamic";

/** Findings: confirmed attacks as a shared queue for the team and its coding agent. */
export default async function FindingsPage() {
  if (!(await consoleSignedIn())) redirect("/login?next=/findings");
  return <FindingsView />;
}
