import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TheaterConsole } from "@/components/theater/theater-console";
import { consoleSignedIn } from "@/app/_server/console-page";

export const metadata: Metadata = { title: "Theater" };
export const dynamic = "force-dynamic";

/** The Theater: where the jury watches attackers being moved into the decoy village, live. */
export default async function TheaterPage() {
  if (!(await consoleSignedIn())) redirect("/login?next=/");
  return <TheaterConsole />;
}
