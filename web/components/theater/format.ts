/**
 * Formatting for the Theater console. Pure functions (unit tested in tests/console-format.test.ts).
 * Every number goes through Intl; the console is English and shows Vienna time (the venue).
 * https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat (read 2026-12-18)
 */

export const LOCALE = "en-US";
export const TIME_ZONE = "Europe/Vienna";

const integer = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat(LOCALE, { notation: "compact", maximumFractionDigits: 1 });
const clock = new Intl.DateTimeFormat(LOCALE, {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  timeZone: TIME_ZONE,
});
const utcClock = new Intl.DateTimeFormat(LOCALE, {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  timeZone: "UTC",
});
const dateTime = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  timeZone: TIME_ZONE,
});
const relative = new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto", style: "long" });

export function formatCount(value: number): string {
  return integer.format(value);
}

/** Token counts: 1,234 below ten thousand, 12.3K above. */
export function formatTokens(value: number): string {
  return value < 10_000 ? integer.format(value) : compact.format(value);
}

/** USD with cents; sub-cent amounts keep up to four decimals so a real $0.0042 is not shown as $0.00. */
export function formatUsd(value: number): string {
  const digits = value !== 0 && Math.abs(value) < 0.01 ? 4 : 2;
  return new Intl.NumberFormat(LOCALE, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: digits,
  }).format(value);
}

/** Elapsed time, never a countdown: "48 s", "4 min 12 s", "2 h 5 min". */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  if (seconds < 60) return `${integer.format(seconds)} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    const rest = seconds % 60;
    return rest === 0 ? `${integer.format(minutes)} min` : `${integer.format(minutes)} min ${integer.format(rest)} s`;
  }
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  return restMinutes === 0 ? `${integer.format(hours)} h` : `${integer.format(hours)} h ${integer.format(restMinutes)} min`;
}

export function formatClock(epochMs: number): string {
  return clock.format(epochMs);
}

export function formatUtcClock(epochMs: number): string {
  return utcClock.format(epochMs);
}

export function formatDateTime(epochMs: number): string {
  return dateTime.format(epochMs);
}

/** "just now", "2 minutes ago", "3 hours ago"; older than a day falls back to the date. */
export function formatAgo(epochMs: number, now: number): string {
  const diffS = Math.round((epochMs - now) / 1000);
  if (Math.abs(diffS) < 10) return "just now";
  if (Math.abs(diffS) < 60) return relative.format(diffS, "second");
  const diffMin = Math.round(diffS / 60);
  if (Math.abs(diffMin) < 60) return relative.format(diffMin, "minute");
  const diffH = Math.round(diffMin / 60);
  if (Math.abs(diffH) < 24) return relative.format(diffH, "hour");
  return dateTime.format(epochMs);
}

/** 0x1234…abcd for hashes and addresses (the full value goes into the title and the link). */
export function shortHash(value: string, head = 6, tail = 4): string {
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export const SNOWTRACE = "https://testnet.snowtrace.io";

export function snowtraceTx(hash: string): string {
  return `${SNOWTRACE}/tx/${encodeURIComponent(hash)}`;
}

export function snowtraceAddress(address: string): string {
  return `${SNOWTRACE}/address/${encodeURIComponent(address)}`;
}

/** Human labels for the deterministic signals (lib/types.ts SIGNAL_KINDS). */
export const SIGNAL_LABELS: Record<string, string> = {
  lure_path: "Opened a lure path",
  not_found_burst: "Burst of not-found requests",
  script_ua_on_lure: "Script user agent on a lure",
  honeytoken_used: "Used a stolen honeytoken",
  exploit_payload: "Sent an exploit payload",
  llms_txt_read: "Read llms.txt",
  markdown_accept: "Asked for markdown",
  agent_ua: "Agent user agent",
  request_cadence: "Machine request cadence",
};

export function signalLabel(kind: string): string {
  return SIGNAL_LABELS[kind] ?? kind.replaceAll("_", " ");
}

export const CHAIN_LABELS: Record<string, string> = {
  canary_funded: "Canary wallet funded",
  canary_drained: "Canary wallet drained",
  attacker_reported: "Reported to the ThreatLedger",
  bounty_paid: "Bounty paid",
  claim_reverted: "Bounty claim reverted: ReportedAttacker",
};

export function chainLabel(kind: string): string {
  return CHAIN_LABELS[kind] ?? kind.replaceAll("_", " ");
}

export function humanize(value: string): string {
  const text = value.replaceAll("_", " ").replaceAll("-", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
