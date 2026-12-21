/**
 * Who may install a listing, and how its content is fetched.
 *
 * Lives in `lib/` rather than beside the catalog actions because both halves
 * of the install path need it -- the module install in `marketplace.ts`
 * (`"use node"`, for archive hashing) and the bundle install in
 * `marketplaceCatalog.ts`. A file that defines Convex functions cannot be
 * imported across that boundary, so the shared code belongs here.
 *
 * The marketplace answers the one question that matters -- does this account
 * hold this listing id? -- and decides what it costs. Nothing here parses a
 * price to decide whether an install may go ahead.
 */

import { ENGINE_TOO_OLD_CODE, engineTooOldMessage } from "@shared/marketplace-engine-too-old";
import { ConvexError } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";
import { type MarketplaceAccess, marketplaceAccessFor } from "./marketplaceAccess";
import {
  type AcquireBody,
  MARKETPLACE_UNAVAILABLE_MESSAGE,
  MarketplaceError,
  marketplaceAuthed,
  marketplaceGet,
  marketplaceServiceToken,
  queryString,
} from "./marketplaceApi";
import { buyerSigningKeyFromEnv, mintBuyerToken } from "./marketplaceBuyerToken";
import { engineReleaseFor } from "./marketplaceEngineVersion";

/**
 * The buyer a purchase belongs to.
 *
 * Scoped to the account, not the instance or the user: a streamer who spins up
 * a second instance has still bought the thing, and a team member installing
 * it is acting for the account that paid. The marketplace treats the whole
 * string as opaque and never parses it, which is what keeps a user model out
 * of that service.
 */
export async function buyerRefFor(ctx: ActionCtx, instanceId: Id<"instances">): Promise<string> {
  return buyerRefForAccount((await instanceForBuyer(ctx, instanceId)).accountId);
}

function buyerRefForAccount(accountId: Id<"accounts">): string {
  return `account:${accountId}`;
}

async function instanceForBuyer(ctx: ActionCtx, instanceId: Id<"instances">) {
  const instance = await ctx.runQuery(internal.instances.getInternal, { instanceId });
  if (!instance) {
    throw new ConvexError("We couldn't find your woofx3.");
  }
  return instance;
}

/**
 * A five-minute marketplace buyer token for the account that owns
 * `instanceId`, for an engine to present in place of the write token.
 *
 * Its `sub` is exactly `buyerRefFor`'s value, and it carries `tier: "dev"`
 * exactly when the instance has dev marketplace access, so the token grants
 * no more than this deployment already asks for on the account's behalf. Like
 * `buyerRefFor`, it does not authorize the caller: the action calling it must
 * already have checked membership (`requireInstanceRoleInAction`).
 *
 * Throws when `MARKETPLACE_BUYER_SIGNING_KEY` or `_KEY_ID` is not set.
 */
export async function buyerTokenFor(ctx: ActionCtx, instanceId: Id<"instances">): Promise<string> {
  const instance = await instanceForBuyer(ctx, instanceId);
  const key = await buyerSigningKeyFromEnv();
  return await mintBuyerToken(buyerRefForAccount(instance.accountId), marketplaceAccessFor(instance), key);
}

/** The slice of the catalog this instance may see. */
export async function marketplaceAccessForInstanceId(
  ctx: ActionCtx,
  instanceId: Id<"instances">
): Promise<MarketplaceAccess> {
  return await ctx.runQuery(internal.instances.getMarketplaceAccess, { instanceId });
}

/** Whether this deployment holds the marketplace's write token. */
export function commerceConfigured(): boolean {
  return Boolean(marketplaceServiceToken());
}

/**
 * What a content fetch for an instance needs: the catalog slice it may see,
 * and the buyer to fetch as when the content is not free.
 */
export interface ContentAccess {
  access: MarketplaceAccess;
  buyerRef: string;
}

export async function contentAccessFor(ctx: ActionCtx, instanceId: Id<"instances">): Promise<ContentAccess> {
  const [access, buyerRef] = await Promise.all([
    marketplaceAccessForInstanceId(ctx, instanceId),
    buyerRefFor(ctx, instanceId),
  ]);
  return { access, buyerRef };
}

/**
 * Fetches a bundle's content for an account that has already claimed the
 * listing with `acquireListing`. With the write token the account asks as
 * the buyer; without it `acquireListing` only let a free listing through,
 * and the marketplace serves that to anyone. The marketplace decides who may
 * have the content either way, so this never does.
 */
export async function fetchClaimedListingContent(path: string, content: ContentAccess): Promise<unknown> {
  if (!commerceConfigured()) {
    return await marketplaceGet(path, content.access);
  }
  return await marketplaceAuthed(`${path}${queryString({ buyerRef: content.buyerRef })}`, "GET");
}

/**
 * Makes sure the account holds a listing before it is installed.
 *
 * With the write token, the marketplace's acquire is the only answer: it
 * records the claim of a free listing or a free upgrade (which is also what
 * counts the install), confirms one already held, and refuses one that costs
 * money or that nobody can acquire. Without the token nothing can be
 * recorded, so only a listing the public catalog prices free installs; the
 * marketplace then serves its content to anyone anyway.
 *
 * The storefront also shows Buy instead of Install, but that is not a guard:
 * this is, and the marketplace refuses paid content to anyone else.
 */
export async function acquireListing(
  ctx: ActionCtx,
  instanceId: Id<"instances">,
  listingId: string,
  listingName: string
): Promise<void> {
  const path = `/catalog/${encodeURIComponent(listingId)}`;
  if (!commerceConfigured()) {
    const payload = await marketplaceGet(path, await marketplaceAccessForInstanceId(ctx, instanceId));
    if (publicListingIsFree(payload)) {
      return;
    }
    console.error(
      `${listingName} is not free and MARKETPLACE_CONVEX_TOKEN is not set, so its purchase cannot be checked`
    );
    throw new ConvexError(MARKETPLACE_UNAVAILABLE_MESSAGE);
  }

  const buyerRef = await buyerRefFor(ctx, instanceId);
  try {
    const engineVersion = await engineReleaseFor(ctx, instanceId);
    await marketplaceAuthed(`${path}/acquire${queryString({ engineVersion })}`, "POST", {
      buyerRef,
    } satisfies AcquireBody);
  } catch (err) {
    const message = acquireRefusal(err, listingName);
    if (message !== null) {
      throw new ConvexError(message);
    }
    throw err;
  }
}

/** What the streamer is told about a listing their account does not hold. */
export function notBoughtMessage(listingName: string): string {
  return `${listingName} hasn't been bought in this account.`;
}

/**
 * What to tell the streamer when acquire refuses, or null for a failure that
 * is not a refusal (and is rethrown as it is).
 */
export function acquireRefusal(err: unknown, listingName: string): string | null {
  if (!(err instanceof MarketplaceError)) {
    return null;
  }
  switch (err.status) {
    case 402:
      return notBoughtMessage(listingName);
    case 404:
      return `${listingName} is no longer in the marketplace.`;
    case 409:
      // The marketplace says why: unpriced, unpublished, or replaced by a
      // newer edition. Its message is written for a person.
      if (err.code === ENGINE_TOO_OLD_CODE) {
        return engineTooOldMessage(err.message);
      }
      return err.code === "listing_unavailable" ? err.message : null;
    default:
      return null;
  }
}

/**
 * What to tell the streamer when a listing's content is refused, or null for
 * a failure that is not a refusal. A 401 reaches here only when this
 * deployment has no write token to ask as the buyer.
 */
export function contentRefusal(err: unknown, listingName: string): string | null {
  if (!(err instanceof MarketplaceError)) {
    return null;
  }
  if (err.status === 403 && err.code === "not_entitled") {
    return notBoughtMessage(listingName);
  }
  if (err.status === 401) {
    console.error(`${listingName} content refused with 401: MARKETPLACE_CONVEX_TOKEN is not set`);
    return MARKETPLACE_UNAVAILABLE_MESSAGE;
  }
  return null;
}

/**
 * Whether a public catalog detail prices a listing free. Only an explicit
 * `pricing.mode` of "free" counts: no pricing means nobody can install it, and
 * a shape this does not recognise refuses rather than installs.
 */
export function publicListingIsFree(payload: unknown): boolean {
  const wrapper = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
  const listing = wrapper?.listing;
  if (!listing || typeof listing !== "object") {
    return false;
  }
  const pricing = (listing as Record<string, unknown>).pricing;
  return Boolean(pricing && typeof pricing === "object" && (pricing as Record<string, unknown>).mode === "free");
}
