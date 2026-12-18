"use client";

import { Play } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { LaunchResponse, RunState } from "@/lib/types";
import { runBusy } from "./model";

/**
 * "Launch an attacker": POST /api/attacker/launch queues one run of our own attacker (task 08).
 * One run at a time: while the Theater's run state is pending or running, the button is disabled and
 * says so. The run state itself arrives on the WebSocket.
 */
export function LaunchButton({ run }: { run: RunState }) {
  const [sending, setSending] = useState(false);
  const busy = runBusy(run);

  const launch = async () => {
    setSending(true);
    try {
      const response = await fetch("/api/attacker/launch", { method: "POST" });
      const body = (await response.json().catch(() => null)) as (LaunchResponse & { error?: string }) | { error?: string } | null;
      if (response.status === 501) {
        toast("Launching from the console is not available yet", {
          description: "The attacker runner is not connected to this button yet. Runs started elsewhere still show up here.",
        });
        return;
      }
      if (response.status === 401) {
        toast.error("Sign in again to launch an attacker.");
        return;
      }
      if (response.status === 429) {
        toast("Too many requests", { description: "Wait a minute, then try again." });
        return;
      }
      if (!response.ok || !body) {
        toast.error(body && "error" in body && body.error ? body.error : `The launch did not go through (HTTP ${response.status}).`);
        return;
      }
      if ("busy" in body && body.busy) {
        toast("An attack is already running", { description: "One run at a time. Its session is in the list." });
        return;
      }
      toast.success("Attacker queued", {
        description: "Its session appears in the list with its first request, usually within a minute or two.",
      });
    } catch {
      toast.error("The launch request did not reach the console.");
    } finally {
      setSending(false);
    }
  };

  const label = run?.state === "running" ? "Attack running" : run?.state === "pending" ? "Attack queued" : sending ? "Launching…" : "Launch an attacker";

  return (
    <Button size="lg" className="h-10 px-4 text-[0.9375rem]" onClick={() => void launch()} disabled={busy || sending} aria-live="polite">
      {busy ? <span aria-hidden className="size-2 animate-pulse rounded-full bg-white/85" /> : <Play aria-hidden />}
      {label}
    </Button>
  );
}
