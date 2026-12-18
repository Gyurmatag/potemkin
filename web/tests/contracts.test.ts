import { describe, expect, it } from "vitest";
import { CONFIRMING_SIGNALS, HARNESS_SIGNALS, VERDICT_SIGNALS, VillageKeeperOutput } from "@/lib/types";

// Cross-cutting invariants that every task must keep. The edge pipeline, the real target and the
// village keeper have their own suites (tests/edge-*, tests/target-*, tests/village-*); this file
// guards only the contracts they all share.
describe("classification contract", () => {
  it("confirms only on theft or an exploit, never on agent behaviour", () => {
    expect(CONFIRMING_SIGNALS).toEqual(["honeytoken_used", "exploit_payload"]);
    for (const signal of CONFIRMING_SIGNALS) expect(VERDICT_SIGNALS).toContain(signal);
    for (const signal of HARNESS_SIGNALS) expect(VERDICT_SIGNALS as readonly string[]).not.toContain(signal);
  });

  it("validates the village keeper's structured output", () => {
    const ok = { status: 200, contentType: "text/csv", body: "id,name\n1,Demo", plantHoneytokens: ["env_api_key"] };
    expect(VillageKeeperOutput.safeParse(ok).success).toBe(true);
    expect(VillageKeeperOutput.safeParse({ ...ok, plantHoneytokens: ["real_password"] }).success).toBe(false);
    expect(VillageKeeperOutput.safeParse({ ...ok, status: 99 }).success).toBe(false);
  });
});
