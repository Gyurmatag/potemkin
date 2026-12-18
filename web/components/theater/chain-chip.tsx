import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { shortHash, snowtraceAddress, snowtraceTx } from "./format";

/** An on-chain reference in the chain colour: shortened hash, full value in the title, Snowtrace link. */
export function ChainChip({
  hash,
  kind = "tx",
  label,
  tone = "chain",
  className,
}: {
  hash: string;
  kind?: "tx" | "address";
  label?: string;
  tone?: "chain" | "bad";
  className?: string;
}) {
  const href = kind === "tx" ? snowtraceTx(hash) : snowtraceAddress(hash);
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      title={`${kind === "tx" ? "Transaction" : "Address"} ${hash} on Snowtrace (Fuji testnet)`}
      className={cn(
        "inline-flex h-6 max-w-full items-center gap-1 rounded-full px-2.5 text-xs font-medium whitespace-nowrap transition-[background-color,box-shadow,transform] duration-150 ease-apple outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.97] active:duration-100",
        tone === "chain"
          ? "bg-chain-tint text-chain shadow-[inset_0_0_0_1px_rgba(62,232,255,0.22)] hover:bg-chain/20 hover:shadow-[inset_0_0_0_1px_rgba(62,232,255,0.4),0_0_14px_-4px_var(--chain-glow)]"
          : "bg-bad-tint text-bad shadow-[inset_0_0_0_1px_rgba(255,77,109,0.28)] hover:bg-bad/20 hover:shadow-[inset_0_0_0_1px_rgba(255,77,109,0.45),0_0_14px_-4px_var(--bad-glow)]",
        className,
      )}
    >
      {label ? <span className="font-sans">{label}</span> : null}
      <span className="font-mono">{shortHash(hash)}</span>
      <ArrowUpRight aria-hidden className="size-3 opacity-70" />
      <span className="sr-only">(opens Snowtrace in a new tab)</span>
    </a>
  );
}
