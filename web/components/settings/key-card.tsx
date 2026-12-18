"use client";

import { Check, KeyRound, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type KeyMeta = { provider: "xai"; last4: string; createdAt: number; verifiedAt: number };
type TestResult = { model: string; latencyMs: number; outputTokens: number | null; sample: string };

const time = (ms: number) => new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(json.error ?? `Request failed (${response.status}).`);
  return json;
}

/** Hosted or bring your own key (DECISIONS S26): which xAI key writes the decoys for this owner's sites. */
export function KeyCard({ initial }: { initial: KeyMeta | null }) {
  const [meta, setMeta] = useState<KeyMeta | null>(initial);
  const [editing, setEditing] = useState(initial === null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState<"save" | "remove" | "test" | null>(null);
  const [test, setTest] = useState<TestResult | null>(null);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!value.trim()) return;
    setBusy("save");
    try {
      const { xai } = await call<{ xai: KeyMeta }>("PUT", "/api/keys", { provider: "xai", key: value.trim() });
      setMeta(xai);
      setValue("");
      setEditing(false);
      setTest(null);
      toast.success("Key checked with xAI and saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the key.");
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    setBusy("remove");
    try {
      await call("DELETE", "/api/keys");
      setMeta(null);
      setEditing(true);
      setTest(null);
      toast.success("Removed. Your sites use the hosted key again.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not remove the key.");
    } finally {
      setBusy(null);
    }
  }

  async function runTest() {
    setBusy("test");
    setTest(null);
    try {
      setTest(await call<TestResult>("POST", "/api/keys/test"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The test call failed.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-[var(--shadow-card)]">
      <header className="flex flex-col gap-1.5 px-6 pt-6 pb-5">
        <h2 className="text-[1.25rem] font-medium tracking-[-0.01em] text-ink">Grok key</h2>
        <p className="max-w-2xl text-[0.9375rem] leading-6 text-muted-foreground">
          Grok writes the decoy pages your attackers see. Use ours, or bring your own xAI key so those calls run on your account, your
          billing and your rate limits.
        </p>
      </header>

      <div className="grid gap-3 px-6 sm:grid-cols-2">
        <Choice
          orb="orb-real"
          title="Hosted"
          text="Potemkin's own xAI key. Nothing to set up."
          active={meta === null}
        />
        <Choice
          orb="orb-village"
          title="Your own key"
          text={meta ? `xai-••••${meta.last4}, checked ${time(meta.verifiedAt)}` : "Your xAI key, checked with xAI and stored encrypted."}
          active={meta !== null}
          mono={meta !== null}
        />
      </div>

      <div className="mt-5 border-t border-line px-6 py-5">
        {editing ? (
          <form onSubmit={save} className="flex flex-col gap-3">
            <label htmlFor="xai-key" className="text-[0.875rem] font-medium text-ink">
              xAI API key
            </label>
            <div className="flex flex-wrap items-center gap-2.5">
              <Input
                id="xai-key"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={value}
                onChange={(event) => setValue(event.target.value)}
                placeholder="xai-…"
                className="h-11 max-w-md flex-1 font-mono"
              />
              <Button type="submit" size="lg" disabled={busy !== null || !value.trim()}>
                {busy === "save" ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <KeyRound aria-hidden className="size-4" />}
                Check and save
              </Button>
              {meta ? (
                <Button type="button" variant="ghost" size="lg" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              ) : null}
            </div>
            <p className="max-w-2xl text-[0.8125rem] leading-5 text-muted-foreground">
              We send it to xAI once to check it, then store it encrypted (AES-256-GCM) and only ever show its last four characters.
              Create one at console.x.ai. Remove it any time to go back to the hosted key.
            </p>
          </form>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <Button onClick={runTest} disabled={busy !== null}>
                {busy === "test" ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
                Test with Grok
              </Button>
              <Button variant="outline" onClick={() => setEditing(true)} disabled={busy !== null}>
                Replace
              </Button>
              <Button variant="ghost" onClick={remove} disabled={busy !== null}>
                {busy === "remove" ? "Removing…" : "Remove"}
              </Button>
            </div>
            {test ? (
              <figure className="flex flex-col gap-2">
                <pre className="overflow-x-auto rounded-xl bg-paper px-4 py-3 font-mono text-[0.8125rem] leading-6 whitespace-pre-wrap text-ink">
                  {test.sample}
                </pre>
                <figcaption className="text-[0.8125rem] text-muted-foreground tabular-nums">
                  A decoy written just now by {test.model} on your key, in {(test.latencyMs / 1000).toFixed(1)} s
                  {test.outputTokens !== null ? `, ${test.outputTokens} output tokens` : ""}. Billed to your xAI account.
                </figcaption>
              </figure>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}

function Choice({ orb, title, text, active, mono }: { orb: string; title: string; text: string; active: boolean; mono?: boolean }) {
  return (
    <div className={cn("flex items-start gap-3.5 rounded-xl border px-4 py-3.5 transition-colors", active ? "border-ink bg-card" : "border-line bg-paper")}>
      <span aria-hidden className={cn("orb mt-0.5 size-7 shrink-0", orb)} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="flex items-center gap-2 text-[0.9375rem] font-medium text-ink">
          {title}
          {active ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-ok-tint px-2 py-0.5 text-[0.75rem] font-medium text-ok">
              <Check aria-hidden className="size-3" /> In use
            </span>
          ) : null}
        </p>
        <p className={cn("text-[0.8125rem] leading-5 text-muted-foreground", mono && "font-mono")}>{text}</p>
      </div>
    </div>
  );
}
