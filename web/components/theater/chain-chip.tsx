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
        "inline-flex h-6 max-w-full items-center gap-1 rounded-full px-2.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        tone === "chain" ? "bg-chain-50 text-chain hover:bg-chain/15" : "bg-bad-50 text-bad hover:bg-bad/15",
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
