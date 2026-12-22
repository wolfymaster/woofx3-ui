import * as Sentry from "@sentry/react";
import type { LogFields, LogSink } from "@/lib/logger";

type SentryOptions = NonNullable<Parameters<typeof Sentry.init>[0]>;

const DEV_TRACES_SAMPLE_RATE = 1.0;
const PRODUCTION_TRACES_SAMPLE_RATE = 0.1;

// `dataCollection` does not reach everything: web vital spans quote the element they measured, attributes and all, and
// long animation frame spans carry the page's full URL.
const ELEMENT_LABELS = /\[(?:aria-label|title|alt|name)="(?:[^"\\]|\\.)*"\]/g;
const URL_QUERY = /(https?:\/\/[^\s?#"']*)[?#][^\s"']*/g;

/** Rewrites every string in a payload, in place, without its element labels and URL query strings. */
export function scrub<T>(payload: T): T {
  if (typeof payload === "string") {
    return payload.replace(ELEMENT_LABELS, "").replace(URL_QUERY, "$1") as T;
  }
  if (typeof payload === "object" && payload !== null) {
    const record = payload as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      record[key] = scrub(record[key]);
    }
  }
  return payload;
}

/** Errors, traces and logs only: no Session Replay, and nothing that identifies the person using the app. */
export function sentryOptions(dsn: string, environment: string, isDev: boolean): SentryOptions {
  return {
    dsn,
    environment,
    tracesSampleRate: isDev ? DEV_TRACES_SAMPLE_RATE : PRODUCTION_TRACES_SAMPLE_RATE,
    // Query strings carry sign-in, invitation and checkout tokens, so none leave the browser.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    },
    // Click and console breadcrumbs quote element labels and logged objects, which can hold names and emails.
    integrations: (defaults) => [
      ...defaults.filter(({ name }) => name !== "Console" && name !== "Breadcrumbs"),
      Sentry.breadcrumbsIntegration({ dom: false }),
      Sentry.browserTracingIntegration(),
    ],
    beforeSend: scrub,
    beforeSendSpan: scrub,
    beforeSendLog: scrub,
  };
}

/** The slice of the SDK the log sink uses, so tests can pass a fake. */
export interface SentryLike {
  logger: Record<"info" | "warn" | "error", (message: string, attributes: Record<string, unknown>) => void>;
  captureException(error: unknown, context: { extra: Record<string, unknown> }): unknown;
  captureMessage(message: string, context: { level: "error"; extra: Record<string, unknown> }): unknown;
}

/** Only primitives and error messages: an object field could hold anything, personal data included. */
function attributesOf(scope: string | undefined, fields: LogFields): Record<string, unknown> {
  const attributes: Record<string, unknown> = scope === undefined ? {} : { scope };
  for (const [key, value] of Object.entries(fields)) {
    if (value instanceof Error) {
      attributes[key] = value.message;
    } else if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      attributes[key] = value;
    }
  }
  return attributes;
}

/** Sends `info` and above as Sentry logs, and each `error` also as an issue. */
export function createSentrySink(sentry: SentryLike): LogSink {
  return ({ level, scope, message, fields = {} }) => {
    if (level === "debug") {
      return;
    }
    const attributes = attributesOf(scope, fields);
    sentry.logger[level](message, attributes);
    if (level !== "error") {
      return;
    }
    const extra = { ...attributes, logMessage: message };
    const error = Object.values(fields).find((value) => value instanceof Error);
    if (error === undefined) {
      sentry.captureMessage(message, { level: "error", extra });
    } else {
      sentry.captureException(error, { extra });
    }
  };
}

/** Starts Sentry and returns the sink that feeds it; with no DSN, nothing starts and there is no sink. */
export function initSentry(dsn: string | undefined, environment: string | undefined, isDev: boolean): LogSink[] {
  if (!dsn) {
    return [];
  }
  Sentry.init(sentryOptions(dsn, environment || (isDev ? "development" : "production"), isDev));
  return [createSentrySink(Sentry)];
}
