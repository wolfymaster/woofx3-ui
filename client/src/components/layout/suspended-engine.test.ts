import { describe, expect, it } from "bun:test";
import { suspensionText } from "./suspended-engine";

describe("suspensionText", () => {
  it.each([
    [{ reason: "no_payment_method", exempt: false }, "The trial ended without a payment method."],
    [{ reason: "no_payment_method", exempt: true }, "Your woofx3 needs a subscription to wake."],
    [{ reason: "operator", exempt: true }, "Your woofx3 needs a subscription to wake."],
    [{ reason: "payment_failed", exempt: false }, "A payment didn't go through."],
  ] as const)("%j", (entry, text) => {
    expect(suspensionText(entry)).toBe(text);
  });
});
