import { describe, expect, it } from "vitest";
import { buildTracePayload, maskSerials, randomHex } from "@/lib/obs/otlp";

describe("maskSerials", () => {
  it("masks VIN- and serial-like tokens, keeping the last four characters", () => {
    expect(maskSerials("Label reads WVWZZZ1KZ8A012345 clearly")).toBe("Label reads •••••••••••••2345 clearly");
    expect(maskSerials("serial SN-0A1234567 ok")).toBe("serial •••••••4567 ok");
  });

  it("leaves ordinary words and short numbers alone", () => {
    expect(maskSerials("Show three fingers next to the label, item 2")).toBe(
      "Show three fingers next to the label, item 2",
    );
    expect(maskSerials("ABCDEFGHIJ")).toBe("ABCDEFGHIJ");
  });
});

describe("buildTracePayload", () => {
  it("builds an OTLP JSON trace with trace attributes on every span and masked content", () => {
    const traceId = randomHex(16);
    const payload = buildTracePayload({
      serviceName: "potemkin",
      traceId,
      traceAttributes: { "langfuse.trace.name": "audit", "langfuse.session.id": "3f2a9c1e-0000-4000-8000-000000000001" },
      spans: [
        {
          spanId: "0123456789abcdef",
          name: "label_check",
          startMs: 1_800_000_000_000,
          endMs: 1_800_000_000_250,
          attributes: {
            "langfuse.observation.type": "generation",
            "gen_ai.request.model": "grok-4.7",
            "gen_ai.usage.input_tokens": 812,
            "langfuse.observation.output": "matched WVWZZZ1KZ8A012345",
            score: 0.5,
            skipped: undefined,
          },
        },
      ],
    });
    const span = payload.resourceSpans[0].scopeSpans[0].spans[0];
    expect(traceId).toMatch(/^[0-9a-f]{32}$/);
    expect(span.traceId).toBe(traceId);
    expect(span.startTimeUnixNano).toBe("1800000000000000000");
    expect(span.endTimeUnixNano).toBe("1800000000250000000");
    const attrs = Object.fromEntries(span.attributes.map((a) => [a.key, a.value]));
    expect(attrs["langfuse.trace.name"]).toEqual({ stringValue: "audit" });
    // Ids are not content: never masked.
    expect(attrs["langfuse.session.id"]).toEqual({ stringValue: "3f2a9c1e-0000-4000-8000-000000000001" });
    expect(attrs["gen_ai.usage.input_tokens"]).toEqual({ intValue: "812" });
    expect(attrs.score).toEqual({ doubleValue: 0.5 });
    expect(attrs["langfuse.observation.output"]).toEqual({ stringValue: "matched •••••••••••••2345" });
    expect("skipped" in attrs).toBe(false);
    expect(span.status).toEqual({ code: 1 });
  });
});
