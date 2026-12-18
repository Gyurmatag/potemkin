import { describe, expect, it } from "vitest";
import { FUJI_CHAIN_ID } from "../harness/evm.js";

describe("Fuji chain guard", () => {
  it("only allows Avalanche Fuji testnet id", () => {
    expect(FUJI_CHAIN_ID).toBe(43113);
  });
});