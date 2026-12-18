import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Plain-language definitions for the words a first-time viewer meets on the console. */
export const GLOSSARY = {
  village:
    "A decoy copy of the app in its own Daytona sandbox. A confirmed attacker is moved there; everything it sees from then on is a front.",
  honeytoken:
    "A fake credential planted for one session only (in a backup file, the JavaScript bundle, admin notes). Using one proves intent and confirms the session.",
  canary: "A small testnet wallet whose key is planted in the village. Draining it reveals the attacker's own wallet address.",
  threatLedger:
    "A public contract on the Avalanche Fuji testnet that lists attacker wallets. Anyone can check it; the BountyVault refuses to pay a listed address.",
  realFlag: "The real CTF flag inside the real app. Untouched means no attacker reached it.",
  fakeFlag: "A flag planted in the village. Submitting it shows the attacker took the decoy for the real app.",
  suspect: "A rule saw scanning, such as opening lure paths or many not-found pages. Suspect sessions still get the real app.",
  confirmed: "The session used a honeytoken or sent an exploit payload. Only these two things confirm; agents reading llms.txt never do.",
  decoyRequests: "Requests answered by the village (the sandbox or a page Grok wrote), not by the real app.",
  realAfterConfirm: "Requests from confirmed attackers that still reached the real app. The goal is 0.",
  generated: "A page the village keeper (Grok) wrote on the spot for a path the decoy did not have.",
  reported: "The drainer's wallet address was written to the ThreatLedger contract on Fuji.",
  heuristic: "A guess about the agent framework, shown for context only. It never decides anything.",
  selfTest: "Our own attacker, a Grok tool loop in a container, run only against our own target to show the perimeter at work.",
} as const;

export type GlossaryTerm = keyof typeof GLOSSARY;

/**
 * A term with its definition on hover or keyboard focus (dotted underline). Carries its own provider,
 * so it also works in isolated renders. Never put it inside another button or link.
 */
export function Term({ term, children, className }: { term: GlossaryTerm; children: React.ReactNode; className?: string }) {
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" className={cn("term inline rounded-[3px] text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50", className)}>
            {children}
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-xs text-pretty">
          {GLOSSARY[term]}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
