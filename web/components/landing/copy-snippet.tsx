"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/** A code line with a copy button: the one thing a visitor needs to take away. */
export function CopySnippet({ code, className }: { code: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={cn("flex items-center gap-3 rounded-2xl border border-line bg-white p-2 pl-5 shadow-[0_1px_2px_rgba(28,25,23,0.04)]", className)}>
      <code className="min-w-0 flex-1 overflow-x-auto py-2 font-mono text-[0.875rem] leading-6 whitespace-nowrap text-ink-2 [scrollbar-width:none]">
        {code}
      </code>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          } catch {
            toast.error("Copy did not work in this browser. Select the line instead.");
          }
        }}
        className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-ink px-4 text-[0.875rem] font-medium text-white transition-colors duration-150 ease-apple outline-none hover:bg-[#2a2522] focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
