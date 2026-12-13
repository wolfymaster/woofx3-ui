import { describe, expect, test } from "bun:test";
import { withTimeout } from "./with-timeout";

describe("withTimeout", () => {
  test("passes through an answer that arrives in time", async () => {
    expect(await withTimeout(Promise.resolve(7), 50)).toBe(7);
  });

  test("passes through a failure that arrives in time", async () => {
    await expect(withTimeout(Promise.reject(new Error("boom")), 50)).rejects.toThrow("boom");
  });

  test("rejects a call that never answers", async () => {
    await expect(withTimeout(new Promise<never>(() => {}), 5)).rejects.toThrow("Timed out after 5 ms");
  });
});
