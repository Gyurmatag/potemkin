import { env } from "cloudflare:workers";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OnboardingClient } from "@/components/onboarding/onboarding-client";
import { ownerForPage } from "@/lib/tag/owner";
import { listSitesForOwner } from "@/lib/tag";

export const metadata: Metadata = { title: "Protect your site" };
export const dynamic = "force-dynamic";

function consoleOrigin(): string {
  const value = (env as unknown as Record<string, unknown>).PUBLIC_ORIGIN;
  return typeof value === "string" && value.length > 0 ? value : "https://potemkin.shiwa.io";
}

/** Self-serve Tier-1 onboarding (DECISIONS S23): a signed-in owner registers sites and gets the one-line tag. */
export default async function OnboardingPage() {
  const owner = await ownerForPage();
  if (!owner) redirect("/login?next=/onboarding");
  const sites = await listSitesForOwner(owner);
  return (
    <OnboardingClient
      origin={consoleOrigin()}
      initialSites={sites.map((s) => ({ id: s.id, origin: s.origin, createdAt: s.createdAt }))}
    />
  );
}
