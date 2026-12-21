import { describe, expect, test } from "bun:test";
import { parseLogRecord, reconnectDelay, withRetries } from "./log-tail";

const config = { reconnectBaseMs: 1000, reconnectMaxMs: 30000 };
const record = { cursor: "api_1.log:42", timestamp: "t", service: "api", level: "info", message: "hi", metadata: {} };

describe("reconnectDelay", () => {
  test("doubles with each failure", () => {
    expect([0, 1, 2].map((n) => reconnectDelay(n, config, () => 1))).toEqual([1000, 2000, 4000]);
  });

  test("stays at the cap", () => {
    expect(reconnectDelay(20, config, () => 1)).toBe(30000);
  });

  test("jitter only shortens the wait, by at most half", () => {
    expect(reconnectDelay(0, config, () => 0)).toBe(500);
  });
});

describe("parseLogRecord", () => {
  test("a well-formed frame is a record", () => {
    expect(parseLogRecord(JSON.stringify(record))?.cursor).toBe("api_1.log:42");
  });

  test.each([
    ["not json", "{"],
    ["not an object", "3"],
    ["null", "null"],
    ["no cursor", JSON.stringify({ ...record, cursor: undefined })],
    ["a non-string message", JSON.stringify({ ...record, message: 7 })],
  ])("%s is dropped", (_name, data) => {
    expect(parseLogRecord(data)).toBeNull();
  });
});

describe("withRetries", () => {
  const retry = { ...config, requestRetries: 2 };
  const noWait = async () => {};

  test("a request that fails once then succeeds returns its value", async () => {
    let calls = 0;
    const value = await withRetries(
      async () => {
        calls += 1;
        if (calls === 1) {
          throw new Error("502 Bad Gateway");
        }
        return "ok";
      },
      retry,
      () => 1,
      noWait
    );
    expect(value).toBe("ok");
    expect(calls).toBe(2);
  });

  test("the last failure is thrown once retries run out", async () => {
    let calls = 0;
    const waits: number[] = [];
    const failing = withRetries(
      async () => {
        calls += 1;
        throw new Error(`failure ${calls}`);
      },
      retry,
      () => 1,
      async (ms) => {
        waits.push(ms);
      }
    );
    await expect(failing).rejects.toThrow("failure 3");
    expect(waits).toEqual([1000, 2000]);
  });
});
