"use client";

import { Play } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { LaunchResponse, type RunState } from "@/lib/types";
import { runBusy } from "./model";

/**
 * "Launch an attacker": POST /api/attacker/launch queues one run of our own attacker against our own
 * target (task 08). One run at a time: while the run is pending or running, the button is disabled
 * and says so. `onLaunched` lets the self-test panel start reading the run's state at once.
 */
export function LaunchButton({ run, busy: busyOverride = false, onLaunched }: { run: RunState; busy?: boolean; onLaunched?: () => void }) {
  const [sending, setSending] = useState(false);
  const busy = busyOverride || runBusy(run);

  const launch = async () => {
    setSending(true);
    try {
      const response = await fetch("/api/attacker/launch", { method: "POST" });
      const raw = (await response.json().catch(() => null)) as unknown;
      const error = raw && typeof raw === "object" && "error" in raw && typeof raw.error === "string" ? raw.error : null;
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
      const body = LaunchResponse.safeParse(raw);
      if (!response.ok || !body.success) {
        toast.error(error ?? `The launch did not go through (HTTP ${response.status}).`);
        return;
      }
      if ("busy" in body.data) {
        toast("A self-test is already running", { description: "One run at a time. Its session is in the list." });
        onLaunched?.();
        return;
      }
      toast.success("Self-test queued", {
        description: "Our attacker's session appears in the list with its first request, usually within a minute or two.",
      });
      onLaunched?.();
    } catch {
      toast.error("The launch request did not reach the console.");
    } finally {
      setSending(false);
    }
  };

  const state = run?.state;
  const label = state === "running" ? "Self-test running" : state === "pending" ? "Self-test queued" : sending ? "Launching…" : "Launch an attacker";

  return (
    <Button className="h-8 rounded-md px-3 text-[0.8125rem]" onClick={() => void launch()} disabled={busy || sending} aria-live="polite">
      {busy ? <span aria-hidden className="size-2 animate-pulse rounded-full bg-white/85" /> : <Play aria-hidden />}
      {label}
    </Button>
  );
}
