import { describe, expect, test } from "bun:test";
import { createLogger } from "@/lib/logger";
import { createSentrySink, initSentry, type SentryLike, scrub, sentryOptions } from "@/lib/sentry";

function fakeSentry() {
  const calls: unknown[][] = [];
  const record =
    (method: string) =>
    (...args: unknown[]) => {
      calls.push([method, ...args]);
    };
  const sentry: SentryLike = {
    logger: { info: record("info"), warn: record("warn"), error: record("error") },
    captureException: record("captureException"),
    captureMessage: record("captureMessage"),
  };
  return { sentry, calls };
}

describe("createSentrySink", () => {
  test("logs primitives only and skips debug", () => {
    const { sentry, calls } = fakeSentry();
    const log = createLogger([createSentrySink(sentry)], "engine");
    log.debug("noise");
    log.warn("slow", { ms: 900, user: { email: "a@b.c" } });
    expect(calls).toEqual([["warn", "slow", { scope: "engine", ms: 900 }]]);
  });

  test("raises an issue from the error a failure carries, or from the message", () => {
    const { sentry, calls } = fakeSentry();
    const log = createLogger([createSentrySink(sentry)]);
    const error = new Error("boom");
    log.error("install failed", { error });
    log.error("no error object");
    expect(calls[1]).toEqual(["captureException", error, { extra: { error: "boom", logMessage: "install failed" } }]);
    expect(calls[3]?.[0]).toBe("captureMessage");
  });
});

describe("scrub", () => {
  test("drops element labels and URL query strings wherever they sit", () => {
    const span = {
      name: 'body > button[aria-label="a@b.c"]',
      attributes: { url: { value: "https://app.example/invite?token=secret#x" }, ms: 3, list: ["/plain", null] },
    };
    expect(scrub(span)).toEqual({
      name: "body > button",
      attributes: { url: { value: "https://app.example/invite" }, ms: 3, list: ["/plain", null] },
    });
  });
});

describe("initSentry", () => {
  test("stays off without a DSN", () => {
    expect(initSentry("", undefined, false)).toEqual([]);
  });

  test("samples every trace in development and a tenth in production, with no personal data", () => {
    expect(sentryOptions("dsn", "development", true).tracesSampleRate).toBe(1);
    const production = sentryOptions("dsn", "production", false);
    expect(production.tracesSampleRate).toBe(0.1);
    expect(production.dataCollection?.userInfo).toBe(false);
    expect(production.dataCollection?.urlQueryParams).toBe(false);
  });
});
