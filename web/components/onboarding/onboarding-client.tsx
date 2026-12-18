"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { CopySnippet } from "@/components/landing/copy-snippet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Site = { id: string; origin: string | null; createdAt: number };

/**
 * The self-serve Tier-1 onboarding flow (DECISIONS S23): name a site, copy the one-line tag, run a safe
 * test agent, then watch it get caught in the Theater. Light theme via the shared semantic tokens.
 */
export function OnboardingClient({ origin, initialSites }: { origin: string; initialSites: Site[] }) {
  const [sites, setSites] = useState<Site[]>(initialSites);
  const [value, setValue] = useState("");
  const [adding, setAdding] = useState(false);

  async function addSite(event: React.FormEvent) {
    event.preventDefault();
    const site = value.trim();
    if (!site) return;
    setAdding(true);
    try {
      const res = await fetch("/api/sites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ site }),
      });
      const json = (await res.json()) as { ok?: boolean; id?: string; error?: string };
      if (!res.ok || !json.ok || !json.id) {
        toast.error(json.error ?? "Could not add that site.");
        return;
      }
      const id = json.id;
      setSites((prev) => (prev.some((s) => s.id === id) ? prev : [{ id, origin: null, createdAt: Date.now() }, ...prev]));
      setValue("");
      toast.success(`Site "${id}" is ready.`);
    } catch {
      toast.error("Could not reach the server.");
    } finally {
      setAdding(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-[920px] px-5 py-16 sm:px-8">
      <header className="max-w-[40rem]">
        <h1 className="display text-[clamp(2.25rem,4.4vw,3.5rem)]">
          Protect a page in <span className="accent-serif">one line</span>.
        </h1>
        <p className="mt-5 text-[1.0625rem] leading-[1.65] text-muted-foreground">
          Drop in one script tag. Potemkin spots AI agents probing your page and quietly diverts them into a decoy — no reverse
          proxy, no DNS change.
        </p>
      </header>

      <section className="mt-12">
        <h2 className="text-sm font-medium tracking-wide text-muted-foreground">1 · Name your site</h2>
        <form onSubmit={addSite} className="mt-3 flex flex-wrap items-center gap-3">
          <Input
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="acme  (or https://acme.example.com)"
            aria-label="Site id or URL"
            className="h-11 max-w-sm"
          />
          <Button type="submit" size="lg" className="h-11 px-5" disabled={adding}>
            {adding ? "Adding…" : "Add site"}
          </Button>
        </form>
      </section>

      <section className="mt-12">
        <h2 className="text-sm font-medium tracking-wide text-muted-foreground">2 · Paste the tag &nbsp;·&nbsp; 3 · Run a test agent</h2>
        {sites.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-line p-6 text-[0.95rem] text-muted-foreground">
            Add a site above to get its one-line tag.
          </p>
        ) : (
          <ul className="mt-4 flex flex-col gap-5">
            {sites.map((site) => (
              <SiteCard key={site.id} site={site} origin={origin} />
            ))}
          </ul>
        )}
      </section>

      <footer className="mt-14 border-t border-line pt-6 text-[0.85rem] leading-[1.6] text-muted-foreground">
        Tier 1 catches AI agents that load the page — they follow the planted bait or use the planted key. API-only bots that
        never render the page are covered by the edge/CNAME upgrade (Tier 2).
      </footer>
    </main>
  );
}

function SiteCard({ site, origin }: { site: Site; origin: string }) {
  const snippet = `<script src="${origin}/tag.js" data-site="${site.id}" defer></script>`;
  const [running, setRunning] = useState(false);
  const [caught, setCaught] = useState<string | null>(null);
  const theaterHref = `/?site=${encodeURIComponent(site.id)}`;

  async function runTest() {
    setRunning(true);
    setCaught(null);
    try {
      const res = await fetch("/api/tag/selftest", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ site: site.id }),
      });
      const json = (await res.json()) as { ok?: boolean; sessionId?: string; error?: string };
      if (!res.ok || !json.ok || !json.sessionId) {
        toast.error(json.error ?? "Self-test could not run.");
        return;
      }
      setCaught(json.sessionId);
      toast.success("A test agent was caught and diverted.");
    } catch {
      toast.error("Could not reach the server.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <li className="rounded-2xl border border-line bg-card p-5">
      <div className="flex items-center justify-between gap-3">
        <code className="font-mono text-[0.9rem] text-ink">{site.id}</code>
        <Link
          href={theaterHref}
          className="inline-flex items-center gap-1 text-[0.85rem] text-muted-foreground transition-colors hover:text-ink"
        >
          Open the Theater <ArrowRight aria-hidden className="size-3.5" />
        </Link>
      </div>
      <CopySnippet code={snippet} className="mt-3" />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={runTest} disabled={running}>
          {running ? "Running…" : "Run a test agent"}
        </Button>
        {caught ? (
          <span className="text-[0.85rem] text-muted-foreground">
            Caught —{" "}
            <Link href={theaterHref} className="text-ink underline underline-offset-4">
              watch it in the Theater
            </Link>
            .
          </span>
        ) : null}
      </div>
    </li>
  );
}
