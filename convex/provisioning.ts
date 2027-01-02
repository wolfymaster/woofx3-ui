import { getAuthUserId } from "@convex-dev/auth/server";
import { ENGINE_NAME_MAX_LENGTH } from "@shared/engine-name";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { type ActionCtx, action, internalAction, query } from "./_generated/server";
import { slugCandidates } from "./lib/firstRun";
import {
  createEngine,
  currentRelease,
  getEngine,
  isMaintenanceConfigured,
  MAINTENANCE_OWNER_TYPE,
  MaintenanceApiError,
  normalizeSlug,
  renameEngine,
  slugAvailability,
} from "./lib/maintenanceClient";
import {
  deleteManagedEngineRow,
  type RetryKind,
  retryManagedEngineRow,
  stepsOf,
  type UpgradeRequestOutcome,
  upgradeManagedEngineRow,
  upgradesEnabled,
  userFacingError,
} from "./lib/managedEngineActions";
import { isUpgrade } from "./lib/releaseVersion";
import { logger } from "./logger";
import { assertPlanCanceled } from "./org/engineRemoval";
import { can, requireActionInAction, viewerRoles } from "./org/policy";
import { performRegistration } from "./registration";

/**
 * Managed engines: the public surface onboarding and the admin page call.
 *
 * The woofx3 maintenance API does the work; these actions decide who may ask
 * for it, keep the provisioning row in step, and never let a secret out. The
 * registration token in particular is generated here, handed to the
 * maintenance API once, and replayed to the engine at registration — no query
 * returns it.
 */

/** 32 random bytes, base64url — inside the maintenance API's `[A-Za-z0-9_-]{32,256}`. */
function generateRegistrationToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of Array.from(bytes)) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function releaseNotesUrl(version: string): string {
  return `https://github.com/wolfymaster/woofx3/releases/tag/${encodeURIComponent(version)}`;
}

export interface UpgradeInfo {
  /** Whether the engine can be upgraded now: it is running, and on a release other than the offered one. */
  available: boolean;
  offered: string | null;
  current: string | null;
  releaseNotesUrl: string | null;
}

export type { UpgradeRequestOutcome } from "./lib/managedEngineActions";

/** Whether this deployment can create managed engines at all. */
export const isAvailable = query({
  args: {},
  handler: async () => {
    return { available: isMaintenanceConfigured() };
  },
});

/**
 * The provisioning row for an instance, for the progress screen and the admin
 * page. Deliberately omits `registrationToken`: it is the only thing standing
 * between a public engine and whoever reaches it first.
 */
export const forInstance = query({
  args: { instanceId: v.id("instances") },
  handler: async (ctx, { instanceId }) => {
    const viewer = await viewerRoles(ctx, { engine: instanceId });
    if (viewer === null || !can(viewer.roles, "viewEngine")) {
      return null;
    }
    const row = await ctx.db
      .query("engineProvisioning")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .first();
    if (!row) {
      return null;
    }
    const { registrationToken: _registrationToken, upgrade, ...rest } = row;
    // Who asked is not the customer's to see: an operator's upgrade shows
    // exactly as one a member started.
    return {
      ...rest,
      upgrade: upgrade ? withoutRequester(upgrade) : undefined,
      canRename: can(viewer.roles, "renameEngine") && row.status === "registered",
    };
  },
});

/**
 * What only the maintenance API knows about a managed engine: whether it has
 * been flagged for an operator's attention. Everything else on the admin page
 * comes from the provisioning row, which the callbacks keep current, so this
 * is fetched once when the page opens rather than subscribed to.
 */
export const engineFlag = action({
  args: { instanceId: v.id("instances") },
  handler: async (ctx, { instanceId }): Promise<{ at: string; reason: string } | null> => {
    const { row } = await requireManagedRow(ctx, instanceId);
    if (!row.maintenanceEngineId) {
      return null;
    }
    const { engine } = await getEngine(row.maintenanceEngineId);
    return engine.flag;
  },
});

/**
 * Whether the engine is behind the release the maintenance API offers. Nothing
 * pushes the offered release, so this is asked when the engine page opens.
 */
export const upgradeInfo = action({
  args: { instanceId: v.id("instances") },
  handler: async (ctx, { instanceId }): Promise<UpgradeInfo> => {
    const { row } = await requireManagedRow(ctx, instanceId);
    if (!upgradesEnabled() || !row.maintenanceEngineId) {
      return { available: false, offered: null, current: null, releaseNotesUrl: null };
    }
    const { version: offered } = await currentRelease();
    const current = row.reportedVersion ?? null;
    return {
      available: row.status === "registered" && isUpgrade(offered, current),
      offered,
      current,
      releaseNotesUrl: releaseNotesUrl(offered),
    };
  },
});

/**
 * Move the engine to the release the maintenance API offers. The caller picks
 * when, never which release.
 *
 * The engine is offline while the new release starts, and the run's callbacks
 * carry the row from here: through the upgrade, a rollback if the release does
 * not come up, and back to registered.
 *
 * A request the maintenance API declines is an outcome, not an error: the
 * reason is on the row for the engine page to show, and the engine was never
 * touched.
 */
export const upgradeManagedEngine = action({
  args: { instanceId: v.id("instances") },
  handler: async (ctx, { instanceId }): Promise<{ outcome: UpgradeRequestOutcome }> => {
    const { row, userId } = await requireManagedRow(ctx, instanceId);
    return upgradeManagedEngineRow(ctx, row, userId);
  },
});

/** Dismiss the outcome of the last upgrade, so the engine page stops showing it. */
export const acknowledgeUpgrade = action({
  args: { instanceId: v.id("instances") },
  handler: async (ctx, { instanceId }): Promise<null> => {
    const { row } = await requireManagedRow(ctx, instanceId);
    await ctx.runMutation(internal.provisioningInternal.recordUpgradeAcknowledged, { provisioningId: row._id });
    return null;
  },
});

/** Live availability for the slug field: format, reserved words and whether it is taken. */
export const checkSlug = action({
  args: { slug: v.string() },
  handler: async (ctx, { slug }): Promise<{ available: boolean; reason?: string }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Not authenticated");
    }
    return slugAvailability(slug);
  },
});

/**
 * Asks the maintenance API for an engine under `slug`.
 *
 * The provisioning row is written before the call, and `externalRef` carries
 * the Convex instance id, which is how callbacks find their way back to it.
 *
 * The idempotency key and body stay the same until the outcome is known, so a
 * response lost after the maintenance API committed gets the same engine back
 * rather than leaving one holding the streamer's own login. A definite refusal
 * ends the request: the maintenance API stores it under the key, so the next
 * attempt needs a new one. Another slug or channel is another key, since the
 * API refuses a key reused with a different body.
 */
async function requestEngine(
  ctx: ActionCtx,
  {
    accountId,
    userId,
    slug,
    twitchChannel,
  }: { accountId: Id<"accounts">; userId: Id<"users">; slug: string; twitchChannel: string | null }
): Promise<{ instanceId: Id<"instances">; engineId: string }> {
  const siteUrl = process.env.CONVEX_SITE_URL;
  if (!siteUrl) {
    throw new Error("CONVEX_SITE_URL is not configured");
  }

  const normalizedSlug = normalizeSlug(slug);
  const reserved = await ctx.runMutation(internal.provisioningInternal.reserveManagedInstance, {
    accountId,
    userId,
    slug: normalizedSlug,
    newRegistrationToken: generateRegistrationToken(),
    newCreateRequestId: crypto.randomUUID(),
  });

  try {
    const created = await createEngine(
      {
        slug: normalizedSlug,
        owner: { type: MAINTENANCE_OWNER_TYPE, ref: accountId },
        externalRef: reserved.instanceId,
        registrationToken: reserved.registrationToken,
        callbackUrl: `${siteUrl}/api/webhooks/maintenance`,
        ...(twitchChannel ? { twitchChannel } : {}),
      },
      `${reserved.createRequestId}:${normalizedSlug}:${twitchChannel ?? ""}`
    );
    await ctx.runMutation(internal.provisioningInternal.recordEngineRequested, {
      provisioningId: reserved.provisioningId,
      maintenanceEngineId: created.engine.id,
      runId: created.run.id,
      steps: stepsOf(created.run),
      publicUrl: created.engine.publicUrl ?? undefined,
    });
    return { instanceId: reserved.instanceId, engineId: created.engine.id };
  } catch (error) {
    await ctx.runMutation(internal.provisioningInternal.recordProvisioningError, {
      provisioningId: reserved.provisioningId,
      error: userFacingError(error),
      // Below 500 the API answered and created nothing. Anything else may have
      // committed, so the request stays open for a retry to learn how it went.
      requestSettled: error instanceof MaintenanceApiError && error.status < 500,
    });
    throw error;
  }
}

/** A slug someone else got to first, or one the maintenance API will never accept. */
function isSlugRefused(error: unknown): boolean {
  return error instanceof MaintenanceApiError && (error.code === "slug_taken" || error.code === "slug_invalid");
}

/**
 * Starts the instance's engine under a username derived from its Twitch login.
 * The create call decides each candidate, so one lost to a race moves to the
 * next. With no candidate left, the connect screen asks the user for a name. An
 * availability check that cannot run does not rule a candidate out, since the
 * create call answers the same question; any other failure is on the row, where
 * the provisioning bar offers Try again.
 *
 * A request whose outcome is unknown goes first and skips the check, since the
 * engine it may have created is what would make its slug read as taken.
 */
async function startDerivedEngine(ctx: ActionCtx, instanceId: Id<"instances">, userId: Id<"users">): Promise<void> {
  const { accountId, login, unsettledSlug } = await ctx.runQuery(internal.provisioningInternal.firstEngineFacts, {
    instanceId,
  });
  const derived = slugCandidates(login).filter((slug) => slug !== unsettledSlug);
  for (const slug of unsettledSlug === null ? derived : [unsettledSlug, ...derived]) {
    const available =
      slug === unsettledSlug
        ? { available: true }
        : await slugAvailability(slug).catch((error: unknown) => {
            logger.warn("provisioning: slug check failed", { slug, error: userFacingError(error) });
            return { available: true };
          });
    if (!available.available) {
      continue;
    }
    try {
      await requestEngine(ctx, { accountId, userId, slug, twitchChannel: login });
      return;
    } catch (error) {
      if (!isSlugRefused(error)) {
        throw error;
      }
    }
  }
  await ctx.runMutation(internal.provisioningInternal.markUsernameNeeded, { instanceId });
}

/**
 * Scheduled when setup finishes on a managed instance with no engine yet
 * (`setup.finishFirstRun`), for the user who finished it: the build is asked
 * for in their name, so `createEngine` decides for them.
 */
export const startFirstEngine = internalAction({
  args: { instanceId: v.id("instances"), userId: v.id("users") },
  handler: async (ctx, { instanceId, userId }) => {
    await startDerivedEngine(ctx, instanceId, userId);
  },
});

/** Create a managed engine under a username the user chose, the connect screen's last resort. */
export const startManagedEngine = action({
  args: { instanceId: v.id("instances"), slug: v.string() },
  handler: async (ctx, { instanceId, slug }): Promise<{ instanceId: Id<"instances">; engineId: string }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Not authenticated");
    }
    const { accountId, login } = await ctx.runQuery(internal.provisioningInternal.firstEngineFacts, { instanceId });
    const twitchChannel = login ?? (await ctx.runQuery(internal.users.twitchChannelForUser, { userId }));
    return requestEngine(ctx, { accountId, userId, slug, twitchChannel });
  },
});

/**
 * Another managed engine for an organization, asked for by its owner from the
 * organization portal. Unlike the first engine, which is named after the
 * owner's Twitch login once setup connects it, this one is named and addressed
 * up front, and has no Twitch channel until its own setup connects one. The
 * build that follows, its trial and its refusals are the first engine's.
 *
 * Asking again while the engine is being built returns the same engine, and a
 * request whose outcome is unknown is replayed under the same idempotency key
 * (`requestEngine`), so a double click or a retry never makes a second one.
 */
export const startNewEngine = action({
  args: { accountId: v.id("accounts"), name: v.string(), slug: v.string() },
  handler: async (ctx, { accountId, name, slug }): Promise<{ instanceId: Id<"instances"> }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Not authenticated");
    }
    if (!isMaintenanceConfigured()) {
      throw new Error("Managed engines are not configured");
    }
    const engineName = name.trim();
    if (!engineName || engineName.length > ENGINE_NAME_MAX_LENGTH) {
      throw new ConvexError({
        code: "invalid_name",
        message: `A woofx3 name is 1 to ${ENGINE_NAME_MAX_LENGTH} characters`,
      });
    }
    const prepared = await ctx.runMutation(internal.provisioningInternal.prepareNewEngine, {
      accountId,
      userId,
      name: engineName,
    });
    if (prepared.building) {
      return { instanceId: prepared.instanceId };
    }
    let requested: { instanceId: Id<"instances"> };
    try {
      requested = await requestEngine(ctx, { accountId, userId, slug, twitchChannel: null });
    } catch (error) {
      if (isSlugRefused(error)) {
        throw new ConvexError({
          code: "slug_refused",
          message: "That address is taken or can't be used. Try another.",
        });
      }
      throw error;
    }
    if (requested.instanceId !== prepared.instanceId) {
      throw new Error(`The engine was requested on ${requested.instanceId}, not the prepared ${prepared.instanceId}`);
    }
    return { instanceId: requested.instanceId };
  },
});

/**
 * Resume a failed run, or re-run a registration that failed after the engine
 * came up. Which one it is depends on how far the row got: an engine that
 * already published a URL does not need provisioning again, unless what failed
 * was a later redeploy, which is resumed like any other run.
 *
 * With no maintenance engine to resume, the request itself is made again, which
 * covers one that died before making a row or before it was answered. An engine
 * the user runs themselves has only its registration to try again.
 */
export const retry = action({
  args: { instanceId: v.id("instances") },
  handler: async (ctx, { instanceId }): Promise<{ retried: RetryKind }> => {
    const { userId } = await requireActionInAction(ctx, { engine: instanceId }, "operateEngine");
    const row = await ctx.runQuery(internal.provisioningInternal.forInstanceInternal, { instanceId });
    if (row?.maintenanceEngineId) {
      return retryManagedEngineRow(ctx, row);
    }
    if (row && row.status !== "failed" && row.status !== "requested") {
      throw new Error("This engine has nothing to try again");
    }
    const instance = await ctx.runQuery(internal.instances.getInternal, { instanceId });
    if (!instance || instance.clientId) {
      throw new Error("This workspace has no engine to build");
    }
    if (instance.hosting !== "managed") {
      const registered = await performRegistration(ctx, { instanceId });
      if (!registered.ok) {
        throw new Error(registered.error);
      }
      return { retried: "registration" };
    }
    // A new build is what the org pays for, so it is asked for as the caller, never as the owner.
    await startDerivedEngine(ctx, instanceId, userId);
    return { retried: "provisioning" };
  },
});

/**
 * Tear the engine down: the maintenance API removes the route, the container,
 * the database and its role. The Convex instance row stays — it owns the
 * account's scenes, workflows and members, and deleting it is a separate,
 * deliberate act.
 */
export const deleteManagedEngine = action({
  args: { instanceId: v.id("instances") },
  handler: async (ctx, { instanceId }): Promise<{ deprovisioning: boolean }> => {
    await requireActionInAction(ctx, { engine: instanceId }, "deleteEngine");
    await assertPlanCanceled(ctx, instanceId);
    // Not requireManagedRow: deleting stays open to the owner while the org is suspended, operating does not.
    return deleteManagedEngineRow(ctx, await managedRow(ctx, instanceId));
  },
});

export type RenameResult = { ok: true; slug: string } | { ok: false; reason: string };

/** What each refusal the maintenance API can give a rename means to the person asking. */
const RENAME_REFUSALS: Readonly<Record<string, string>> = {
  slug_taken: "That name is taken. Try another.",
  slug_invalid: "Names are 3 to 30 lowercase letters, numbers or single hyphens, and some are reserved.",
  rename_too_soon: "You can change your name once every 30 days.",
  engine_not_ready: "Your woofx3 is busy right now. Try again once it's back to running.",
  run_in_progress: "Your woofx3 is busy right now. Try again in a few minutes.",
};

/**
 * Change the engine's public name, for its owner. Nothing about the running
 * engine changes and overlays stay up, so this is safe mid-stream.
 *
 * Each attempt has its own idempotency key, because the maintenance API stores
 * refusals under a key and would repeat "too soon" or "taken" for as long as it
 * keeps it. Asking again after a lost response is safe without one: it answers a
 * rename to the name the engine already has with success.
 */
export const renameManagedEngine = action({
  args: { instanceId: v.id("instances"), slug: v.string() },
  handler: async (ctx, { instanceId, slug }): Promise<RenameResult> => {
    await requireActionInAction(ctx, { engine: instanceId }, "renameEngine");
    const { row } = await requireManagedRow(ctx, instanceId);
    if (!row.maintenanceEngineId || row.status !== "registered") {
      return { ok: false, reason: "Your woofx3 has to be up and running before you can change its name." };
    }
    const next = normalizeSlug(slug);
    try {
      await renameEngine(row.maintenanceEngineId, next, crypto.randomUUID());
    } catch (error) {
      const reason = error instanceof MaintenanceApiError ? RENAME_REFUSALS[error.code] : undefined;
      if (reason === undefined) {
        throw error;
      }
      return { ok: false, reason };
    }
    await ctx.runMutation(internal.provisioningInternal.recordEngineRenamed, { provisioningId: row._id, slug: next });
    return { ok: true, slug: next };
  },
});

function withoutRequester<T extends { requestedBy?: unknown }>(upgrade: T): Omit<T, "requestedBy"> {
  const { requestedBy: _requestedBy, ...shown } = upgrade;
  return shown;
}

/** A caller who operates the engine, and a provisioning row to act on. */
async function requireManagedRow(
  ctx: ActionCtx,
  instanceId: Id<"instances">
): Promise<{ row: Doc<"engineProvisioning">; userId: Id<"users"> }> {
  const { userId } = await requireActionInAction(ctx, { engine: instanceId }, "operateEngine");
  return { row: await managedRow(ctx, instanceId), userId };
}

async function managedRow(ctx: ActionCtx, instanceId: Id<"instances">): Promise<Doc<"engineProvisioning">> {
  const row = await ctx.runQuery(internal.provisioningInternal.forInstanceInternal, { instanceId });
  if (!row) {
    throw new Error("This workspace has no managed engine");
  }
  return row;
}
