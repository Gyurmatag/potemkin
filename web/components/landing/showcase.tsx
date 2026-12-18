"use client";

import { ArrowUpRight } from "lucide-react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { useState } from "react";
import { cn } from "@/lib/utils";

type TabKey = "detect" | "divert" | "record";

const TABS: { key: TabKey; label: string; orb: string }[] = [
  { key: "detect", label: "Detect", orb: "orb-real" },
  { key: "divert", label: "Divert", orb: "orb-village" },
  { key: "record", label: "Record", orb: "orb-chain" },
];

/**
 * The product in three moves, one tab each: a segmented control on paper, and under it a stage with
 * the move's orb on the right and a white sheet that says exactly what happens.
 */
export function Showcase({ ledgerAddress }: { ledgerAddress: string | null }) {
  const [tab, setTab] = useState<TabKey>("detect");
  return (
    <TabsPrimitive.Root value={tab} onValueChange={(value) => setTab(value as TabKey)} className="paper flex flex-col gap-2 rounded-[28px] p-2">
      <TabsPrimitive.List aria-label="What Potemkin does" className="grid grid-cols-3 gap-1">
        {TABS.map((item) => (
          <TabsPrimitive.Trigger
            key={item.key}
            value={item.key}
            className={cn(
              "flex h-14 items-center justify-center gap-3 rounded-[20px] text-[1.0625rem] text-muted-foreground transition-[background-color,color,box-shadow] duration-200 ease-apple outline-none hover:text-ink focus-visible:ring-3 focus-visible:ring-ring/50",
              "data-[state=active]:bg-white data-[state=active]:text-ink data-[state=active]:shadow-[0_1px_2px_rgba(28,25,23,0.06),0_0_0_1px_rgba(28,25,23,0.06)]",
            )}
          >
            <span aria-hidden className={cn("orb size-3.5 !shadow-none", item.orb)} />
            {item.label}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>

      <TabsPrimitive.Content value="detect" className="outline-none">
        <Stage orb="orb-real">
          <Sheet title="Everyone gets your real app" text="Potemkin watches each session for the two things nobody does by accident: using a credential it planted, or sending an exploit payload. Classification is deterministic code; a model never decides who is an attacker.">
            <ul className="flex flex-col divide-y divide-line">
              <Rule signal="Uses a planted credential" verdict="Confirmed" tone="bad" />
              <Rule signal="Sends an exploit payload" verdict="Confirmed" tone="bad" />
              <Rule signal="Opens a lure or scans for missing paths" verdict="Suspect" tone="warn" />
              <Rule signal="Reads llms.txt or asks for markdown" verdict="Welcome" tone="ok" />
              <Rule signal="Announces itself as an AI agent" verdict="Welcome" tone="ok" />
            </ul>
          </Sheet>
        </Stage>
      </TabsPrimitive.Content>

      <TabsPrimitive.Content value="divert" className="outline-none">
        <Stage orb="orb-village">
          <Sheet title="Confirmed attackers move into the village" text="Mid-session, the attacker is routed into its own isolated sandbox running a decoy copy of your app. Grok writes the pages it asks for on the spot, with fresh keys that lead nowhere. Your users and your data never see it.">
            <div className="flex flex-col gap-3 pt-1">
              <Lane title="Your app" detail="People and well-behaved agents" kind="real" />
              <Lane title="The village" detail="One Daytona sandbox per attacker" kind="front" />
            </div>
          </Sheet>
        </Stage>
      </TabsPrimitive.Content>

      <TabsPrimitive.Content value="record" className="outline-none">
        <Stage orb="orb-chain">
          <Sheet title="Stolen keys name the thief" text="Every village plants a canary testnet wallet. When an attacker drains it, the receiving address goes into a shared ThreatLedger contract on Avalanche, so every site behind Potemkin learns about it at once.">
            {ledgerAddress ? (
              <a
                href={`https://testnet.snowtrace.io/address/${ledgerAddress}`}
                target="_blank"
                rel="noreferrer"
                className="group flex items-center justify-between gap-4 rounded-2xl border border-line bg-paper px-4 py-3 outline-none transition-colors duration-150 ease-apple hover:bg-paper-2 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-[0.875rem] font-medium text-ink">ThreatLedger on Avalanche Fuji</span>
                  <span className="truncate font-mono text-[0.8125rem] text-muted-foreground">{ledgerAddress}</span>
                </span>
                <ArrowUpRight aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-apple group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </a>
            ) : null}
          </Sheet>
        </Stage>
      </TabsPrimitive.Content>
    </TabsPrimitive.Root>
  );
}

function Stage({ orb, children }: { orb: string; children: React.ReactNode }) {
  return (
    <div className="relative grid min-h-[34rem] overflow-hidden rounded-[22px] bg-[#f0eeeb] p-4 sm:p-8 lg:grid-cols-[minmax(0,30rem)_1fr] lg:p-10">
      <div className="relative z-10 flex items-center">{children}</div>
      <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 hidden w-[58%] lg:block">
        <div className="absolute top-1/2 left-[42%] size-[26rem] -translate-x-1/2 -translate-y-1/2">
          <div className={cn("orb size-full", orb, orb === "orb-village" && "orb-front")} />
        </div>
        <div className={cn("orb absolute top-[12%] right-[-4rem] size-40 opacity-70 blur-[1px]", orb)} />
        <div className={cn("orb absolute bottom-[-3rem] left-[4%] size-28 opacity-60 blur-[2px]", orb)} />
      </div>
    </div>
  );
}

function Sheet({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="flex w-full flex-col gap-5 rounded-[20px] bg-white p-6 shadow-[0_1px_2px_rgba(28,25,23,0.05),0_20px_40px_-24px_rgba(28,25,23,0.25)] sm:p-7">
      <div className="flex flex-col gap-2.5">
        <h3 className="display text-[1.75rem] leading-[1.1]">{title}</h3>
        <p className="text-[0.9375rem] leading-6 text-muted-foreground">{text}</p>
      </div>
      {children}
    </div>
  );
}

const TONE = {
  bad: "bg-bad-tint text-bad",
  warn: "bg-warn-tint text-warn",
  ok: "bg-ok-tint text-ok",
} as const;

function Rule({ signal, verdict, tone }: { signal: string; verdict: string; tone: keyof typeof TONE }) {
  return (
    <li className="flex items-center justify-between gap-4 py-2.5 text-[0.9375rem]">
      <span className="text-ink-2">{signal}</span>
      <span className={cn("inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-[0.75rem] font-medium", TONE[tone])}>{verdict}</span>
    </li>
  );
}

function Lane({ title, detail, kind }: { title: string; detail: string; kind: "real" | "front" }) {
  return (
    <div className={cn("flex items-center gap-4 rounded-2xl px-4 py-3.5", kind === "real" ? "real-line bg-white" : "stage")}>
      <span aria-hidden className={cn("orb size-8 shrink-0 !shadow-none", kind === "real" ? "orb-real" : "orb-village orb-front")} />
      <span className="flex min-w-0 flex-col">
        <span className="text-[0.9375rem] font-medium text-ink">{title}</span>
        <span className="text-[0.8125rem] text-muted-foreground">{detail}</span>
      </span>
      <span className={cn("ml-auto text-[0.75rem] font-medium", kind === "real" ? "text-ok" : "text-decoy")}>
        {kind === "real" ? "Solid: real" : "Dashed: a front"}
      </span>
    </div>
  );
}
