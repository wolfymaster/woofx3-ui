import { describe, expect, test } from "bun:test";
import { Analytics, AnalyticsEvent, type PostHogLike, type PrivacySignals, scrubEvent } from "@/lib/analytics";

function setup(options: { key?: string; signals?: PrivacySignals } = {}) {
  const calls: unknown[][] = [];
  const record =
    (method: string) =>
    (...args: unknown[]) => {
      calls.push([method, ...args]);
    };
  const client: PostHogLike = {
    init: record("init"),
    capture: record("capture"),
    opt_in_capturing: record("opt_in"),
    opt_out_capturing: record("opt_out"),
    reset: record("reset"),
  };
  const stored = new Map<string, string>();
  let loads = 0;
  const analytics = new Analytics({
    key: options.key ?? "phc_test",
    load: async () => {
      loads += 1;
      return client;
    },
    storage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => void stored.set(key, value) },
    signals: options.signals ?? {},
  });
  return { analytics, calls, loads: () => loads };
}

// PostHog loads asynchronously; lets the queued calls run before asserting.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("Analytics", () => {
  test("loads nothing and records nothing before an answer", async () => {
    const { analytics, loads } = setup();
    analytics.boot();
    analytics.track(AnalyticsEvent.CheckoutCompleted, {});
    await settle();
    expect(analytics.consent()).toBeNull();
    expect(loads()).toBe(0);
  });

  test("sends straight to PostHog after a yes, once per key", async () => {
    const { analytics, calls } = setup();
    analytics.setConsent("granted");
    analytics.trackOnce("checkout.1", AnalyticsEvent.CheckoutCompleted, {});
    analytics.trackOnce("checkout.1", AnalyticsEvent.CheckoutCompleted, {});
    await settle();
    expect(calls[0]?.[2]).toMatchObject({
      api_host: "https://us.i.posthog.com",
      autocapture: false,
      disable_session_recording: true,
    });
    expect(calls.slice(1)).toEqual([["capture", "checkout_completed", {}]]);
  });

  test("never asks without a key or when the browser says not to track", () => {
    for (const { analytics } of [
      setup({ key: "" }),
      setup({ signals: { doNotTrack: "1" } }),
      setup({ signals: { globalPrivacyControl: true } }),
    ]) {
      analytics.setConsent("granted");
      expect(analytics.askable).toBe(false);
      expect(analytics.consent()).toBe("denied");
    }
  });

  test("strips query strings and fragments from every URL an event carries", () => {
    const event = scrubEvent({
      uuid: "1",
      event: "sign_up_completed",
      properties: { $current_url: "https://app.example/auth?token=secret", plan: "pro" },
      $set_once: { $initial_referrer: "https://ref.example/a#frag" },
    });
    expect(event?.properties).toEqual({ $current_url: "https://app.example/auth", plan: "pro" });
    expect(event?.$set_once).toEqual({ $initial_referrer: "https://ref.example/a" });
  });
});
