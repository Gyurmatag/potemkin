import { env } from "cloudflare:workers";
import type { Metadata } from "next";
import { DemoLive } from "@/components/demo/demo-live";

export const metadata: Metadata = {
  title: "Live demo",
  description: "Watch a real AI agent attack an app protected by Potemkin, live from the production system.",
};
export const dynamic = "force-dynamic";

function text(name: string, fallback: string): string {
  const value = (env as unknown as Record<string, unknown>)[name];
  return typeof value === "string" && value.length > 0 ? value : fallback;
}

/** Public, no login: the latest real attacker run against our own target, read live (never a replay). */
export default function DemoPage() {
  return <DemoLive targetHost={text("TARGET_HOST", "potemkin-ctf.shiwa.io")} />;
}
