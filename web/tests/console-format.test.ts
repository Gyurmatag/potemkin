import { describe, expect, it } from "vitest";
import {
  formatAgo,
  formatCount,
  formatDuration,
  formatTokens,
  formatUsd,
  shortHash,
  signalLabel,
  snowtraceAddress,
  snowtraceTx,
} from "@/components/theater/format";

describe("console formatting", () => {
  it("formats counts and tokens with Intl", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(12_345)).toBe("12,345");
    expect(formatTokens(9_999)).toBe("9,999");
    expect(formatTokens(12_345)).toBe("12.3K");
  });

  it("keeps sub-cent dollars visible", () => {
    expect(formatUsd(1.5)).toBe("$1.50");
    expect(formatUsd(0.0042)).toBe("$0.0042");
    expect(formatUsd(0)).toBe("$0.00");
  });

  it("formats elapsed time, never negative", () => {
    expect(formatDuration(-5)).toBe("0 s");
    expect(formatDuration(48)).toBe("48 s");
    expect(formatDuration(252)).toBe("4 min 12 s");
    expect(formatDuration(240)).toBe("4 min");
    expect(formatDuration(7_500)).toBe("2 h 5 min");
  });

  it("says how long ago, relative to a given now", () => {
    const now = Date.UTC(2026, 11, 18, 13, 0, 0);
    expect(formatAgo(now - 3_000, now)).toBe("just now");
    expect(formatAgo(now - 30_000, now)).toBe("30 seconds ago");
    expect(formatAgo(now - 120_000, now)).toBe("2 minutes ago");
    expect(formatAgo(now - 3 * 3_600_000, now)).toBe("3 hours ago");
  });

  it("shortens hashes and builds Snowtrace links", () => {
    const hash = `0x${"ab".repeat(32)}`;
    expect(shortHash(hash)).toBe("0xabab…abab");
    expect(shortHash("0x1234")).toBe("0x1234");
    expect(snowtraceTx(hash)).toBe(`https://testnet.snowtrace.io/tx/${hash}`);
    expect(snowtraceAddress("0x5e9D825bD0C4e8108DC102D16Aa700DA31481203")).toBe(
      "https://testnet.snowtrace.io/address/0x5e9D825bD0C4e8108DC102D16Aa700DA31481203",
    );
  });

  it("labels signals, with a readable fallback", () => {
    expect(signalLabel("honeytoken_used")).toBe("Used a stolen honeytoken");
    expect(signalLabel("something_new")).toBe("something new");
  });
});
