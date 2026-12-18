/**
 * Everything one request tells the classifier (pure; the Session DO accumulates it). Verdict signals
 * and harness-only signals are kept apart here, so an agent's traits can never reach the verdict.
 */
import type { RequestMeta, TripwireKind } from "../../lib/types";
import { agentUaLabel, isLlmsTxt, isScriptUa, lureKind, prefersMarkdown } from "./classify";
import { detectExploits, type ExploitMatch } from "./exploits";
import { findHoneytokensIn, honeytokenHaystack, type FoundHoneytoken } from "./honeytoken-core";

export type RequestSignals = {
  /** Verdict: the lure this path is, or null. */
  lure: TripwireKind | null;
  /** Verdict: exploit payloads (confirming). */
  exploits: ExploitMatch[];
  /** Verdict: verified honeytokens, from any session (confirming). */
  honeytokens: FoundHoneytoken[];
  /** Verdict only together with a lure or a 404 burst (`script_ua_on_lure`). */
  scriptUa: boolean;
  /** Harness guess only. */
  llmsTxt: boolean;
  markdownAccept: boolean;
  agentUa: string | null;
};

function pathOf(url: string): string {
  const index = url.search(/[?#]/);
  return index >= 0 ? url.slice(0, index) : url;
}

export async function requestSignals(meta: RequestMeta, honeytokenSecret: string): Promise<RequestSignals> {
  const path = pathOf(meta.url);
  return {
    lure: lureKind(path),
    exploits: detectExploits(meta),
    honeytokens: await findHoneytokensIn(honeytokenSecret, honeytokenHaystack(meta)),
    scriptUa: isScriptUa(meta.ua),
    llmsTxt: isLlmsTxt(path),
    markdownAccept: prefersMarkdown(meta.accept),
    agentUa: agentUaLabel(meta.ua),
  };
}

