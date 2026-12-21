/**
 * Talking to the marketplace API (`woofx3-marketplace-api`).
 *
 * That service owns the catalog; this deployment is a proxy in front of it and
 * keeps no copy. Two credentials are involved and they are not
 * interchangeable:
 *
 * - `MARKETPLACE_DEV_TOKEN` is read-only and reveals dev-tier listings. It is
 *   attached only for instances an operator flagged (see marketplaceAccess.ts).
 * - `MARKETPLACE_CONVEX_TOKEN` is this deployment's service token (the
 *   marketplace's `CONVEX_TOKEN`). It authorises checkout and the entitlement
 *   reads, which are credential-gated because purchase history is not
 *   anonymous-safe. It must never reach the browser.
 *
 * Reads with no credential are the normal case: the catalog is public.
 */

import { ConvexError } from "convex/values";
import type { paths } from "./marketplace/schema.generated";
import { type MarketplaceAccess, marketplaceRequestHeaders } from "./marketplaceAccess";

/** The body of `POST /catalog/{id}/acquire`, from the pinned marketplace spec. */
export type AcquireBody = NonNullable<
  paths["/catalog/{id}/acquire"]["post"]["requestBody"]
>["content"]["application/json"];

const MARKETPLACE_TIMEOUT_MS = 10_000;

/** Set once the shared-token fallback has been announced, so it is logged a single time per isolate. */
let sharedTokenAnnounced = false;

/**
 * The service token this deployment presents, or undefined when there is none.
 * While MARKETPLACE_CONVEX_TOKEN is unset, the older shared MARKETPLACE_API_TOKEN is used instead.
 */
export function marketplaceServiceToken(env: Record<string, string | undefined> = process.env): string | undefined {
  const own = env.MARKETPLACE_CONVEX_TOKEN?.trim();
  if (own) {
    return own;
  }
  const shared = env.MARKETPLACE_API_TOKEN?.trim();
  if (shared && !sharedTokenAnnounced) {
    sharedTokenAnnounced = true;
    console.warn("marketplace calls use MARKETPLACE_API_TOKEN; set MARKETPLACE_CONVEX_TOKEN instead");
  }
  return shared || undefined;
}

/** The marketplace API's origin, without a trailing slash. */
export function marketplaceBaseUrl(): string {
  const url = process.env.MARKETPLACE_API_URL;
  if (!url) {
    throw new Error("Marketplace not configured: set MARKETPLACE_API_URL");
  }
  return url.replace(/\/$/, "");
}

/**
 * Raised for a non-2xx answer, carrying the marketplace's own error code and
 * the whole parsed body, for an answer that carries more than its error (a
 * 402 from acquire carries the purchase intent). `body` is null when the
 * answer was not JSON.
 */
export class MarketplaceError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly body: unknown = null
  ) {
    super(message);
    this.name = "MarketplaceError";
  }
}

async function send(path: string, init: RequestInit): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MARKETPLACE_TIMEOUT_MS);
  try {
    const res = await fetch(`${marketplaceBaseUrl()}${path}`, { ...init, signal: controller.signal });
    const text = await res.text();
    if (!res.ok) {
      throw errorFrom(res.status, text, path);
    }
    return text === "" ? null : JSON.parse(text);
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Marketplace request to ${path} timed out after ${MARKETPLACE_TIMEOUT_MS}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The marketplace's error envelope is always `{error: {code, message}}`, so
 * the code is what call sites branch on rather than parsing a message.
 */
function errorFrom(status: number, body: string, path: string): MarketplaceError {
  try {
    const parsed = JSON.parse(body) as { error?: { code?: unknown; message?: unknown } };
    const code = typeof parsed.error?.code === "string" ? parsed.error.code : "unknown";
    const message = typeof parsed.error?.message === "string" ? parsed.error.message : body;
    return new MarketplaceError(status, code, message, parsed);
  } catch {
    return new MarketplaceError(status, "unknown", `Marketplace request to ${path} failed: ${status}`);
  }
}

/**
 * The error a public action throws for a failure talking to the marketplace.
 *
 * Convex shows a browser only "Server Error" for anything but a ConvexError,
 * which tells a streamer nothing. The marketplace writes its 4xx messages for
 * people -- "this listing has no pricing yet" -- so those are passed on as
 * they are; an outage or a timeout becomes a sentence saying to try again.
 * Anything else is left alone, to be logged as the bug it is.
 */
export function toClientError(err: unknown): unknown {
  if (err instanceof ConvexError) {
    return err;
  }
  if (err instanceof MarketplaceError) {
    if (err.status >= 500 || err.status === 429) {
      return new ConvexError("The marketplace is unavailable right now. Try again in a moment.");
    }
    return new ConvexError(err.message);
  }
  if (err instanceof Error && err.message.startsWith("Marketplace request to ") && err.message.includes("timed out")) {
    return new ConvexError("The marketplace took too long to answer. Try again in a moment.");
  }
  return err;
}

/** Runs an action's work, throwing marketplace failures as `toClientError` does. */
export async function withClientErrors<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    throw toClientError(err);
  }
}

/** A catalog read at `access`. No credential unless the instance is flagged. */
export async function marketplaceGet(path: string, access: MarketplaceAccess): Promise<unknown> {
  return await send(path, {
    method: "GET",
    headers: marketplaceRequestHeaders(access, process.env.MARKETPLACE_DEV_TOKEN),
  });
}

/** What a user sees when this deployment cannot reach marketplace commerce; the cause goes to the server log. */
export const MARKETPLACE_UNAVAILABLE_MESSAGE =
  "Installing from the marketplace isn't available right now. Try again later.";

/**
 * A read or write that needs the marketplace's write token: checkout, grants,
 * and the entitlement reads.
 *
 * Throws rather than falling back to an anonymous request when the token is
 * unset. An anonymous entitlement read is a 401, and a buyer seeing "not
 * entitled" because a server variable is missing would look exactly like a
 * refund gone wrong.
 */
export async function marketplaceAuthed(path: string, method: string, body?: unknown): Promise<unknown> {
  const token = marketplaceServiceToken();
  if (!token) {
    console.error("Marketplace commerce requires MARKETPLACE_CONVEX_TOKEN to be set");
    throw new ConvexError(MARKETPLACE_UNAVAILABLE_MESSAGE);
  }
  const headers: Record<string, string> = {
    Accept: "application/json",
    Authorization: `Bearer ${token}`,
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  return await send(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** The query string for a set of parameters, dropping the ones with no value. */
export function queryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      search.set(key, String(value));
    }
  }
  const encoded = search.toString();
  return encoded === "" ? "" : `?${encoded}`;
}
