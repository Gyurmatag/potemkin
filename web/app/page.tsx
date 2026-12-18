import { env } from "cloudflare:workers";
import type { Metadata } from "next";
import { consoleSignedIn } from "@/app/_server/console-page";
import { LandingPage } from "@/components/landing/landing-page";
import { TheaterConsole } from "@/components/theater/theater-console";

export const metadata: Metadata = { title: { absolute: "Potemkin · Deception for AI agents" } };
export const dynamic = "force-dynamic";

function binding(name: "TARGET_HOST" | "PUBLIC_ORIGIN" | "THREAT_LEDGER_ADDRESS"): string | null {
  const value = (env as unknown as Record<string, unknown>)[name];
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** Signed out: the product page. Signed in: the Theater, where attackers are moved into the village live. */
export default async function HomePage() {
  if (!(await consoleSignedIn())) {
    return <LandingPage origin={binding("PUBLIC_ORIGIN") ?? "https://potemkin.shiwa.io"} ledgerAddress={binding("THREAT_LEDGER_ADDRESS")} />;
  }
  return <TheaterConsole targetHost={binding("TARGET_HOST")} />;
}
