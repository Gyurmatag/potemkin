"use client";

import { ArrowRight, Globe, Loader2, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { CopySnippet } from "@/components/landing/copy-snippet";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Site = { id: string; origin: string | null; createdAt: number };

const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/**
 * The signed-in owner's sites (DECISIONS S23): add a site, copy its one-line tag, send a test probe and
 * follow it in the Theater. Every number and session here comes from D1; nothing is simulated in the UI.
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
      toast.success(`${id} is ready. Paste its line into your pages.`);
    } catch {
      toast.error("Could not reach the server.");
    } finally {
      setAdding(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-[1040px] flex-col gap-6 px-5 pt-8 pb-12 sm:px-8">
      <PageHeader
        title="Sites"
        description="Each site gets one line for its pages. Potemkin then tells AI agents apart by what they do and moves the ones that attack into a decoy."
      />

      <form onSubmit={addSite} className="paper flex flex-col gap-3 rounded-2xl px-6 py-5">
        <label htmlFor="site" className="text-[0.9375rem] font-medium text-ink">
          Add a site
        </label>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative max-w-md flex-1">
            <Globe aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-faint" />
            <Input
              id="site"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="shop.example.com, or a short name"
              autoComplete="off"
              spellCheck={false}
              className="h-11 pl-10"
            />
          </div>
          <Button type="submit" size="lg" disabled={adding || !value.trim()}>
            {adding ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Plus aria-hidden className="size-4" />}
            Add site
          </Button>
        </div>
      </form>

      {sites.length === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-2xl border border-dashed border-line-strong px-6 py-10">
          <p className="text-[1rem] font-medium text-ink">No sites yet</p>
          <p className="max-w-xl text-[0.9375rem] leading-6 text-muted-foreground">
            Add the site you want to protect. You get its line right away; nothing changes on your side until you paste it.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {sites.map((site) => (
            <SiteCard key={site.id} site={site} origin={origin} />
          ))}
        </ul>
      )}

      <p className="max-w-3xl text-[0.8125rem] leading-5 text-muted-foreground">
        The line covers agents that load your pages. Agents that only call your API directly are covered when Potemkin runs in
        front of your app at the edge, as it does for{" "}
        <Link href="/demo" className="text-ink underline underline-offset-4">
          the live demo
        </Link>
        .
      </p>
    </main>
  );
}

function SiteCard({ site, origin }: { site: Site; origin: string }) {
  const snippet = `<script src="${origin}/tag.js" data-site="${site.id}" defer></script>`;
  const [running, setRunning] = useState(false);
  const [caught, setCaught] = useState<string | null>(null);
  const theaterHref = `/?site=${encodeURIComponent(site.id)}`;

  async function runProbe() {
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
        toast.error(json.error ?? "The test probe could not run.");
        return;
      }
      setCaught(json.sessionId);
      toast.success("The probe used the planted key and was confirmed.");
    } catch {
      toast.error("Could not reach the server.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <li className="flex flex-col gap-4 rounded-2xl border border-line bg-card px-6 py-5 shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden className="orb orb-real size-8 shrink-0" />
          <div className="min-w-0">
            <p className="truncate font-mono text-[0.9375rem] font-medium text-ink">{site.id}</p>
            <p className="text-[0.8125rem] text-muted-foreground">
              {site.origin ? `${site.origin} · ` : ""}Added {day(site.createdAt)}
            </p>
          </div>
        </div>
        <Button asChild variant="ghost">
          <Link href={theaterHref}>
            Open in the Theater <ArrowRight aria-hidden className="size-3.5" />
          </Link>
        </Button>
      </div>
      <CopySnippet code={snippet} />
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <Button variant="outline" onClick={runProbe} disabled={running}>
          {running ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
          Send a test probe
        </Button>
        <p className="text-[0.8125rem] leading-5 text-muted-foreground">
          {caught ? (
            <>
              Confirmed and diverted.{" "}
              <Link href={theaterHref} className="text-ink underline underline-offset-4">
                See it in the Theater
              </Link>
              .
            </>
          ) : (
            "A scripted client that takes this site's planted key and uses it once, through the same rules as a real attacker."
          )}
        </p>
      </div>
    </li>
  );
}
