import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { type QueryCtx, query } from "./_generated/server";
import { isUsable } from "./lib/entitlements";
import { engineBuildStalled } from "./lib/firstRun";
import type { LifecycleReason } from "./lib/organization";
import { selfHostedFallbackOn } from "./lib/selfHostedFallback";
import { getInstanceMembership } from "./lib/teamAccess";
import { billingFor, suspensionOf } from "./org/billing";
import { membershipsOfBatch, ownedAccountOf } from "./org/membership";
import { orgCan, orgRoleOf } from "./org/policy";

// Bounds the read of a user's engine memberships; a user is on a handful.
const MAX_MEMBERSHIPS = 100;
const MAX_ORG_ENGINES = 50;

/**
 * Where the dashboard sends a signed-in user. The dashboard needs an engine:
 * a user with no registered engine is sent to where they get one (`landing`), or to reconnect the
 * self-hosted one they own and have used before, and a hosted engine
 * whose org is suspended is locked to a page that says so. A managed engine
 * that is still being built is enterable too, with `starting` telling the
 * dashboard to show the shell and a waiting state instead of engine panels.
 */
export type DashboardEntry =
  | { kind: "engine"; instanceId: Id<"instances">; starting: boolean }
  | {
      kind: "createEngine";
      accountId: Id<"accounts"> | null;
      landing: "onboarding" | "account";
    }
  | { kind: "reconnect"; instanceId: Id<"instances"> }
  | {
      kind: "suspended";
      instanceId: Id<"instances">;
      reason: LifecycleReason;
      /** The organization was on a complimentary plan that has ended, so the lock asks for a subscription. */
      exempt: boolean;
      canManageBilling: boolean;
      ownerName: string | null;
      /** An engine of theirs that still works, such as a self-hosted one, which no plan touches. */
      openInstead: { instanceId: Id<"instances">; name: string } | null;
    };

/** A membership the dashboard can open, and whether its engine has finished registering. */
interface EnterableEngine {
  engine: Doc<"instances">;
  starting: boolean;
  /** Its organization's billing is suspended, so it opens to a page that says so. */
  locked: boolean;
}

/** The statuses a managed engine passes through while woofx3 builds and registers it. */
const BUILDING_STATUSES: ReadonlySet<Doc<"engineProvisioning">["status"]> = new Set([
  "requested",
  "provisioning",
  "ready",
  "registering",
]);

function byNewest(a: EnterableEngine, b: EnterableEngine): number {
  return b.engine.createdAt - a.engine.createdAt;
}

/**
 * The engine to open: the selected one, else the user's default, else the
 * newest registered one, else the newest still starting. A registered engine
 * wins the fallback so an older working one is not hidden behind a new one
 * that is still coming up. With `skipLocked`, only a selected engine opens to
 * its lock while another one works.
 */
function chooseEngine(
  engines: EnterableEngine[],
  selectedId: Id<"instances"> | null,
  defaultId: Id<"instances"> | undefined,
  skipLocked: boolean
): EnterableEngine | null {
  const selected = engines.find((candidate) => candidate.engine._id === selectedId);
  if (selected) {
    return selected;
  }
  const working = skipLocked ? engines.filter((candidate) => !candidate.locked) : [];
  const candidates = working.length > 0 ? working : engines;
  const preferred = candidates.find((candidate) => candidate.engine._id === defaultId);
  if (preferred) {
    return preferred;
  }
  const registered = candidates.filter((candidate) => !candidate.starting).sort(byNewest)[0];
  return registered ?? [...candidates].sort(byNewest)[0] ?? null;
}

/** Whether a managed engine is gone or going, whatever credentials its instance still holds. */
export function engineLeaving(provisioning: Doc<"engineProvisioning"> | null): boolean {
  return provisioning?.status === "deprovisioning" || provisioning?.status === "deleted";
}

/**
 * How the dashboard opens an engine: as `registered`, as `starting` while
 * woofx3 is building it, or not at all (null). A failed, torn-down or
 * unregistered self-hosted engine is finished on its account page or in setup.
 */
export async function engineOpening(
  ctx: QueryCtx,
  engine: Doc<"instances">,
  now: number
): Promise<"registered" | "starting" | null> {
  if (engine.hosting !== "managed") {
    return engine.clientId ? "registered" : null;
  }
  const provisioning = await ctx.db
    .query("engineProvisioning")
    .withIndex("by_instance", (q) => q.eq("instanceId", engine._id))
    .first();
  if (engineLeaving(provisioning)) {
    return null;
  }
  if (engine.clientId) {
    return "registered";
  }
  if (provisioning === null || !BUILDING_STATUSES.has(provisioning.status)) {
    return null;
  }
  return engineBuildStalled({ provisioning, managedEngine: true, completedAt: null, now }) ? null : "starting";
}

/**
 * The self-hosted engine an owner has used before and has to connect again:
 * the selected one, else the newest. One that never reported is still first
 * setup's to finish.
 */
async function engineToReconnect(
  ctx: QueryCtx,
  accountId: Id<"accounts">,
  selectedId: Id<"instances"> | null
): Promise<Doc<"instances"> | null> {
  const engines = await ctx.db
    .query("instances")
    .withIndex("by_account", (q) => q.eq("accountId", accountId))
    .collect();
  const used = engines.filter(
    (engine) => engine.hosting !== "managed" && !engine.clientId && engine.lastEngineActivityAt !== undefined
  );
  return used.find((engine) => engine._id === selectedId) ?? used.sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;
}

async function enterableEnginesOf(ctx: QueryCtx, userId: Id<"users">, now: number): Promise<EnterableEngine[]> {
  const memberships = await ctx.db
    .query("instanceMembers")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .take(MAX_MEMBERSHIPS);
  const engines = await Promise.all(memberships.map((membership) => ctx.db.get(membership.instanceId)));
  const enterable: EnterableEngine[] = [];
  for (const engine of engines) {
    if (engine === null) {
      continue;
    }
    const opening = await engineOpening(ctx, engine, now);
    if (opening !== null) {
      enterable.push({
        engine,
        starting: opening === "starting",
        locked: (await suspensionOf(ctx, engine)) !== null,
      });
    }
  }
  return enterable;
}

/**
 * Someone with no engine is here to get one, so they onboard. The exceptions
 * have a reason to be in their account: they run woofx3 themselves, they
 * belong to an organization someone else owns, or their hosted engine is still
 * being removed, which setup would take for one being built.
 */
async function landingWithoutEngine(
  ctx: QueryCtx,
  userId: Id<"users">,
  owned: Doc<"accounts"> | null
): Promise<"onboarding" | "account"> {
  if (owned === null) {
    return (await membershipsOfBatch(ctx, userId, 1)).length === 0 ? "onboarding" : "account";
  }
  if (owned.selfHosted) {
    return "account";
  }
  const instances = await ctx.db
    .query("instances")
    .withIndex("by_account", (q) => q.eq("accountId", owned._id))
    .take(MAX_ORG_ENGINES);
  if (instances.some((instance) => instance.hosting === "external")) {
    return "account";
  }
  const provisioning = await ctx.db
    .query("engineProvisioning")
    .withIndex("by_account", (q) => q.eq("accountId", owned._id))
    .take(MAX_ORG_ENGINES);
  return provisioning.some((row) => row.status === "deprovisioning") ? "account" : "onboarding";
}

/**
 * Locked while the org's billing projection is suspended, by the rule every
 * managed-engine action is refused by (`requireEngineUsable`). Only hosted
 * engines are billed, and an org with no billing yet keeps its engine.
 */
async function suspendedEntry(
  ctx: QueryCtx,
  engine: Doc<"instances">,
  userId: Id<"users">,
  openInstead: Doc<"instances"> | null
): Promise<DashboardEntry | null> {
  const suspension = await suspensionOf(ctx, engine);
  if (suspension === null) {
    return null;
  }
  const reason = suspension.summary.stateReason;
  if (reason === null) {
    throw new Error(`org ${engine.accountId} is suspended with no reason`);
  }
  const account = await ctx.db.get(engine.accountId);
  if (account === null) {
    throw new Error(`instance ${engine._id} belongs to missing account ${engine.accountId}`);
  }
  const owner = await ctx.db.get(account.ownerId);
  return {
    kind: "suspended",
    instanceId: engine._id,
    reason,
    exempt: suspension.summary.exemptUntil !== null,
    canManageBilling: orgCan(await orgRoleOf(ctx, account, userId), "manageBilling"),
    ownerName: owner?.name ?? null,
    openInstead: openInstead === null ? null : { instanceId: openInstead._id, name: openInstead.name },
  };
}

/**
 * `selectedInstanceId` is the engine the dashboard has selected, so switching
 * engines re-checks the lock for the new one. Null when unauthenticated.
 */
export const entry = query({
  args: { selectedInstanceId: v.union(v.id("instances"), v.null()) },
  handler: async (ctx, { selectedInstanceId }): Promise<DashboardEntry | null> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      return null;
    }
    const settings = await ctx.db
      .query("userSettings")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    const engines = await enterableEnginesOf(ctx, userId, Date.now());
    const separate = await selfHostedFallbackOn(ctx, { userId });
    const engine = chooseEngine(engines, selectedInstanceId, settings?.defaultInstanceId, separate);
    if (engine === null) {
      const owned = await ownedAccountOf(ctx, userId);
      const disconnected = owned === null ? null : await engineToReconnect(ctx, owned._id, selectedInstanceId);
      if (disconnected !== null) {
        return { kind: "reconnect", instanceId: disconnected._id };
      }
      return {
        kind: "createEngine",
        accountId: owned?._id ?? null,
        landing: await landingWithoutEngine(ctx, userId, owned),
      };
    }
    const fallback = separate ? chooseEngine(engines, null, settings?.defaultInstanceId, separate) : null;
    const openInstead = fallback === null || fallback.locked ? null : fallback.engine;
    return (
      (await suspendedEntry(ctx, engine.engine, userId, openInstead)) ?? {
        kind: "engine",
        instanceId: engine.engine._id,
        starting: engine.starting,
      }
    );
  },
});

/**
 * The engine a new browser session opens: the user's default, or null to stay on the one used last. When that one is
 * paused and another works, the working one, so nobody signs in to a lock they can walk around. Null when
 * unauthenticated.
 */
export const signInEngine = query({
  args: { lastUsedId: v.union(v.id("instances"), v.null()) },
  handler: async (ctx, { lastUsedId }): Promise<{ instanceId: Id<"instances"> | null } | null> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      return null;
    }
    const settings = await ctx.db
      .query("userSettings")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    const defaultId = settings?.defaultInstanceId ?? null;
    if (!(await selfHostedFallbackOn(ctx, { userId }))) {
      return { instanceId: defaultId };
    }
    const engines = await enterableEnginesOf(ctx, userId, Date.now());
    const opens = engines.find((candidate) => candidate.engine._id === (defaultId ?? lastUsedId));
    if (opens && !opens.locked) {
      return { instanceId: opens.engine._id };
    }
    const instead = chooseEngine(engines, null, lastUsedId ?? undefined, true);
    return { instanceId: instead === null || instead.locked ? defaultId : instead.engine._id };
  },
});

/**
 * What onboarding tells the owner about paying for a hosted engine:
 * - trial: the org is on its free trial, so the engine just gets built
 * - choosePlan: the trial is used up and its billing isn't usable, so no
 *   engine is built until the owner picks a plan in the portal
 */
export type PlanPrompt = { kind: "trial"; endsAt: number } | { kind: "choosePlan" };

/**
 * Null for anyone but the org's owner, for a self-hosted engine, and when
 * nothing needs saying: an invitee or a self-hosted owner never sees a trial
 * or a plan prompt.
 */
export const planPrompt = query({
  args: { instanceId: v.id("instances") },
  handler: async (ctx, { instanceId }): Promise<PlanPrompt | null> => {
    const userId = await getAuthUserId(ctx);
    const instance = await ctx.db.get(instanceId);
    if (userId === null || instance === null || instance.hosting !== "managed") {
      return null;
    }
    if ((await getInstanceMembership(ctx, instanceId, userId)) === null) {
      return null;
    }
    const account = await ctx.db.get(instance.accountId);
    if (account === null) {
      throw new Error(`instance ${instanceId} belongs to missing account ${instance.accountId}`);
    }
    if (!orgCan(await orgRoleOf(ctx, account, userId), "manageBilling")) {
      return null;
    }
    const subscription = (await billingFor(ctx, account._id))?.summary ?? null;
    if (subscription === null) {
      return null;
    }
    if (subscription.state === "trialing") {
      if (subscription.nextBillingAt === null) {
        throw new Error(`account ${account._id} is trialing with no trial end`);
      }
      return { kind: "trial", endsAt: subscription.nextBillingAt };
    }
    if (subscription.state === "payment_lapsed") {
      return { kind: "choosePlan" };
    }
    return isUsable(subscription) ? null : { kind: "choosePlan" };
  },
});
