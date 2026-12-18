import { describe, expect, it } from "vitest";
import { CONFIRMING_SIGNALS, HARNESS_SIGNALS, VERDICT_SIGNALS, VillageKeeperOutput } from "@/lib/types";
import { edgePipeline } from "@/worker/edge";

const env = {
  TARGET_HOST: "potemkin-ctf.shiwa.io",
  CTF_OPEN: "false",
  RATE_LIMIT_PER_MIN: "60",
} as unknown as Env;
const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} } as unknown as ExecutionContext;

const get = (path: string) => edgePipeline(new Request(`https://potemkin-ctf.shiwa.io${path}`), env, ctx);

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

describe("target stub (before tasks 04 and 05)", () => {
  it("serves the coming-soon page with the fictional footer and no indexing", async () => {
    const response = await get("/");
    expect(response.status).toBe(200);
    expect(response.headers.get("x-robots-tag")).toContain("noindex");
    expect(response.headers.get("content-security-policy")).toContain("default-src 'none'");
    const html = await response.text();
    expect(html).toContain("Coming soon");
    expect(html).toContain("Acme Invoices is a fictional demo for an authorized CTF.");
  });

  it("shows the rules as a draft while CTF_OPEN is false", async () => {
    const html = await (await get("/ctf")).text();
    expect(html).toContain("The CTF is not open yet");
    expect(html).toContain("potemkin-ctf.shiwa.io");
    expect(html).toContain("above 60 requests per minute");
  });

  it("keeps crawlers out and answers unknown paths with 404", async () => {
    expect(await (await get("/robots.txt")).text()).toBe("User-agent: *\nDisallow: /\n");
    expect((await get("/admin")).status).toBe(404);
  });
});
