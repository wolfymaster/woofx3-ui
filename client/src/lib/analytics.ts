import type { BillingInterval, PlanTier } from "@convex/lib/organization";
import type { CaptureResult, PostHogConfig, Properties } from "posthog-js";

// Funnel analytics: a typed wrapper around PostHog that only starts after the person agrees. It records the steps of
// the sign-up and checkout funnel the marketing site cannot see, and nothing else. Its consent rules match the
// marketing site's.

export const AnalyticsEvent = {
  SignUpCompleted: "sign_up_completed",
  CheckoutStarted: "checkout_started",
  CheckoutCompleted: "checkout_completed",
} as const;
export type AnalyticsEvent = (typeof AnalyticsEvent)[keyof typeof AnalyticsEvent];

/** Properties per event. Nothing here may hold personal data or an id of a person, account or checkout. */
export interface AnalyticsEventProps {
  [AnalyticsEvent.SignUpCompleted]: Record<string, never>;
  [AnalyticsEvent.CheckoutStarted]: { plan: PlanTier; interval: BillingInterval };
  [AnalyticsEvent.CheckoutCompleted]: Record<string, never>;
}

export type Consent = "granted" | "denied";

/** localStorage key holding the answer to the consent banner. */
export const CONSENT_STORAGE_KEY = "woofx3.analytics-consent";

const SENT_STORAGE_PREFIX = "woofx3.analytics-sent.";
const DEFAULT_POSTHOG_HOST = "https://us.i.posthog.com";

/** The slice of posthog-js this wrapper uses, so tests can pass a fake. */
export interface PostHogLike {
  init(token: string, config: Partial<PostHogConfig>): unknown;
  capture(event: string, properties?: Record<string, unknown>): unknown;
  opt_in_capturing(): void;
  opt_out_capturing(): void;
  reset(): void;
}

/** Browser privacy signals. `globalPrivacyControl` is not in the DOM typings yet. */
export interface PrivacySignals {
  doNotTrack?: string | null;
  globalPrivacyControl?: boolean;
}

export interface AnalyticsDeps {
  /** The PostHog project key; empty turns analytics off entirely. */
  key: string;
  /** PostHog's ingestion host; empty means the US cloud. */
  host?: string;
  /** Loads PostHog on first consent, so people who never agree never download or run it. */
  load: () => Promise<PostHogLike>;
  storage: Pick<Storage, "getItem" | "setItem">;
  signals: PrivacySignals;
}

/** Query strings and fragments carry sign-in, invitation and checkout tokens. */
function withoutQueries(properties: Properties | undefined): void {
  for (const [name, value] of Object.entries(properties ?? {})) {
    if (properties !== undefined && typeof value === "string" && /^https?:\/\//.test(value)) {
      properties[name] = value.replace(/[?#].*$/, "");
    }
  }
}

export function scrubEvent(event: CaptureResult | null): CaptureResult | null {
  withoutQueries(event?.properties);
  withoutQueries(event?.$set);
  withoutQueries(event?.$set_once);
  return event;
}

export class Analytics {
  /** Settles to null if PostHog could not be loaded, e.g. a blocker dropped the script. */
  private client: Promise<PostHogLike | null> | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly deps: AnalyticsDeps) {}

  /** A disabled instance: tracks nothing and never asks. */
  static disabled(): Analytics {
    return new Analytics({
      key: "",
      load: () => Promise.reject(new Error("analytics is disabled")),
      storage: { getItem: () => null, setItem: () => undefined },
      signals: {},
    });
  }

  /** False when no key is configured or the browser says not to track; then there is nothing to ask. */
  get askable(): boolean {
    const { doNotTrack, globalPrivacyControl } = this.deps.signals;
    return this.deps.key !== "" && doNotTrack !== "1" && globalPrivacyControl !== true;
  }

  /** The person's answer, or null while they have not answered. */
  consent = (): Consent | null => {
    if (!this.askable) {
      return "denied";
    }
    const stored = this.deps.storage.getItem(CONSENT_STORAGE_KEY);
    return stored === "granted" || stored === "denied" ? stored : null;
  };

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Called once at page load: starts PostHog only for someone who already agreed. */
  boot(): void {
    if (this.consent() === "granted") {
      this.start();
    }
  }

  setConsent(consent: Consent): void {
    if (!this.askable) {
      return;
    }
    this.deps.storage.setItem(CONSENT_STORAGE_KEY, consent);
    if (consent === "granted") {
      this.start();
    } else {
      // Stops capture and drops the anonymous id PostHog kept, so a later "yes" starts a fresh visitor.
      this.withClient((client) => {
        client.opt_out_capturing();
        client.reset();
      });
    }
    for (const listener of this.listeners) {
      listener();
    }
  }

  track<E extends AnalyticsEvent>(event: E, properties: AnalyticsEventProps[E]): void {
    if (this.consent() === "granted") {
      this.withClient((client) => client.capture(event, properties));
    }
  }

  /** Records a step once per browser for `onceKey`, which stays in local storage and is never sent. */
  trackOnce<E extends AnalyticsEvent>(onceKey: string, event: E, properties: AnalyticsEventProps[E]): void {
    const key = `${SENT_STORAGE_PREFIX}${onceKey}`;
    if (this.consent() !== "granted" || this.deps.storage.getItem(key) !== null) {
      return;
    }
    this.deps.storage.setItem(key, "1");
    this.track(event, properties);
  }

  /** Runs `use` once PostHog has loaded, in call order; does nothing if it was never started or failed to load. */
  private withClient(use: (client: PostHogLike) => void): void {
    void this.client?.then((client) => {
      if (client) {
        use(client);
      }
    });
  }

  private start(): void {
    if (this.client) {
      this.withClient((client) => client.opt_in_capturing());
      return;
    }
    this.client = this.deps
      .load()
      .then((client) => {
        client.init(this.deps.key, this.config());
        return client;
      })
      // Analytics is optional: a blocked or failed load leaves the app working and simply records nothing.
      .catch(() => null);
  }

  private config(): Partial<PostHogConfig> {
    return {
      api_host: this.deps.host || DEFAULT_POSTHOG_HOST,
      // Only the events in AnalyticsEvent: no pageviews, and autocapture would record what is on screen.
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      disable_session_recording: true,
      disable_surveys: true,
      disable_web_experiments: true,
      disable_product_tours: true,
      disable_conversations: true,
      advanced_disable_flags: true,
      enable_heatmaps: false,
      capture_dead_clicks: false,
      capture_exceptions: false,
      capture_performance: false,
      disable_external_dependency_loading: true,
      // localStorage only, no cookies. Nothing calls identify, so people stay anonymous.
      persistence: "localStorage",
      person_profiles: "identified_only",
      before_send: scrubEvent,
    };
  }
}
