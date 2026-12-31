import { escapeDollarKeys } from "@shared/dollar-keys";
import { type ObjectType, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { waitingForField } from "./lib/moduleRemovalFields";
import { completeImportItemByCorrelation } from "./lib/setupImportLedger";
import { completeStarterItemByCorrelation } from "./lib/starterPackLedger";
import { deleteWorkflowHealth } from "./workflowHealth";

/**
 * Record a pending engine round-trip so the webhook handler can correlate
 * the eventual echo back to the originating action call.
 */
export const insertPending = internalMutation({
  args: {
    correlationKey: v.string(),
    instanceId: v.id("instances"),
    op: v.union(v.literal("create"), v.literal("update"), v.literal("delete")),
    expiresAt: v.number(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("pendingWorkflowOperations", args);
  },
});

/**
 * Look up the webhook-confirmed outcome for a correlationKey. Used by the
 * action-side polling loop to detect when the engine has acknowledged a
 * mutation.
 */
export const findCompletion = internalQuery({
  args: { correlationKey: v.string() },
  handler: async (ctx, { correlationKey }) => {
    return ctx.db
      .query("completedWorkflowOperations")
      .withIndex("by_correlation", (q) => q.eq("correlationKey", correlationKey))
      .first();
  },
});

const resolveWorkflowCorrelationArgs = {
  correlationKey: v.string(),
  engineWorkflowId: v.string(),
  op: v.union(v.literal("create"), v.literal("update"), v.literal("delete")),
};

/**
 * Resolve a pending operation when its webhook echo arrives: delete the
 * pending row (if still present) and record the completion. Works for
 * create/update events.
 */
export async function resolveWorkflowCorrelation(
  ctx: MutationCtx,
  { correlationKey, engineWorkflowId, op }: ObjectType<typeof resolveWorkflowCorrelationArgs>
) {
  const pending = await ctx.db
    .query("pendingWorkflowOperations")
    .withIndex("by_correlation", (q) => q.eq("correlationKey", correlationKey))
    .first();
  if (pending) {
    await ctx.db.delete(pending._id);
  }
  await ctx.db.insert("completedWorkflowOperations", {
    correlationKey,
    engineWorkflowId,
    op,
    completedAt: Date.now(),
  });
  if (op === "create") {
    await completeStarterItemByCorrelation(ctx, correlationKey, engineWorkflowId);
    await completeImportItemByCorrelation(ctx, correlationKey, engineWorkflowId);
  }
}

/**
 * Delete a completion record. Intended for action-side cleanup once the
 * engineWorkflowId has been observed, to avoid unbounded growth.
 */
export const clearCompletion = internalMutation({
  args: { correlationKey: v.string() },
  handler: async (ctx, { correlationKey }) => {
    const row = await ctx.db
      .query("completedWorkflowOperations")
      .withIndex("by_correlation", (q) => q.eq("correlationKey", correlationKey))
      .first();
    if (row) {
      await ctx.db.delete(row._id);
    }
  },
});

const upsertFromWebhookArgs = {
  instanceId: v.id("instances"),
  engineWorkflowId: v.string(),
  definition: v.any(),
  isEnabled: v.boolean(),
  revision: v.optional(v.number()),
  // Absent from an engine without groups, or a callback that does not know
  // them; the stored list is then left as it is.
  groupIds: v.optional(v.array(v.string())),
  waitingFor: waitingForField,
  // Set when it came with a module. What does not say leaves the stored one.
  projectionKey: v.optional(v.string()),
};

/**
 * Mirror a workflow row from a webhook snapshot. Upsert keyed on
 * (instanceId, engineWorkflowId); idempotent for duplicate deliveries.
 */
export async function upsertWorkflowFromWebhook(
  ctx: MutationCtx,
  {
    instanceId,
    engineWorkflowId,
    definition,
    isEnabled,
    revision,
    groupIds,
    waitingFor,
    projectionKey,
  }: ObjectType<typeof upsertFromWebhookArgs>
) {
  const storedDefinition = escapeDollarKeys(definition);
  const existing = await ctx.db
    .query("workflows")
    .withIndex("by_engine_id", (q) => q.eq("instanceId", instanceId).eq("engineWorkflowId", engineWorkflowId))
    .first();
  const now = Date.now();
  if (existing) {
    // Callbacks can arrive out of order, and a late one must not put steps back
    // to an older copy that an editor would then save from.
    if (revision !== undefined && existing.revision !== undefined && revision < existing.revision) {
      return existing._id;
    }
    await ctx.db.patch(existing._id, {
      definition: storedDefinition,
      isEnabled,
      revision,
      waitingFor,
      ...(groupIds === undefined ? {} : { groupIds }),
      ...(projectionKey === undefined ? {} : { projectionKey: projectionKey || undefined }),
      updatedAt: now,
    });
    return existing._id;
  }
  return ctx.db.insert("workflows", {
    instanceId,
    engineWorkflowId,
    definition: storedDefinition,
    isEnabled,
    revision,
    groupIds,
    waitingFor,
    projectionKey: projectionKey || undefined,
    createdAt: now,
    updatedAt: now,
  });
}

export const upsertFromWebhook = internalMutation({ args: upsertFromWebhookArgs, handler: upsertWorkflowFromWebhook });

const MAX_ROWS_FOLLOWING_A_WORKFLOW = 1000;

/** Points what holds a merged-away workflow's id at the workflow its steps moved into. */
async function followMergedWorkflow(
  ctx: MutationCtx,
  instanceId: Id<"instances">,
  engineWorkflowId: string,
  mergedInto: string
) {
  const macros = await ctx.db
    .query("macros")
    .withIndex("by_instance_and_sort_order", (q) => q.eq("instanceId", instanceId))
    .take(MAX_ROWS_FOLLOWING_A_WORKFLOW);
  for (const macro of macros) {
    if (macro.config.workflowId === engineWorkflowId) {
      await ctx.db.patch(macro._id, { config: { ...macro.config, workflowId: mergedInto } });
    }
  }
  const packItems = await ctx.db
    .query("starterPackItems")
    .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
    .take(MAX_ROWS_FOLLOWING_A_WORKFLOW);
  for (const item of packItems) {
    if (item.kind === "workflow" && item.engineId === engineWorkflowId) {
      await ctx.db.patch(item._id, { engineId: mergedInto });
    }
  }
}

const deleteFromWebhookArgs = {
  instanceId: v.id("instances"),
  engineWorkflowId: v.string(),
  mergedInto: v.optional(v.string()),
};

/**
 * Delete a mirrored workflow row in response to a workflow.deleted webhook.
 */
export async function deleteWorkflowFromWebhook(
  ctx: MutationCtx,
  { instanceId, engineWorkflowId, mergedInto }: ObjectType<typeof deleteFromWebhookArgs>
) {
  if (mergedInto) {
    await followMergedWorkflow(ctx, instanceId, engineWorkflowId, mergedInto);
  }
  const row = await ctx.db
    .query("workflows")
    .withIndex("by_engine_id", (q) => q.eq("instanceId", instanceId).eq("engineWorkflowId", engineWorkflowId))
    .first();
  if (row) {
    await ctx.db.delete(row._id);
  }
  await deleteWorkflowHealth(ctx, instanceId, engineWorkflowId);
}

export const deleteFromWebhook = internalMutation({ args: deleteFromWebhookArgs, handler: deleteWorkflowFromWebhook });

const EXPIRED_PENDING_BATCH = 100;

/**
 * Remove expired pending operations. Scheduled via the crons module so
 * pending rows that never received a webhook echo don't accumulate. Nothing
 * reads a pending row except by its correlation key, so an expired one is
 * harmless until it goes and the sweep can run rarely; a full batch continues
 * straight away rather than waiting for the next tick.
 */
export const sweepExpiredPending = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const expired = await ctx.db
      .query("pendingWorkflowOperations")
      .withIndex("by_expiry", (q) => q.lte("expiresAt", now))
      .take(EXPIRED_PENDING_BATCH);
    for (const row of expired) {
      await ctx.db.delete(row._id);
    }
    if (expired.length === EXPIRED_PENDING_BATCH) {
      await ctx.scheduler.runAfter(0, internal.workflowInternal.sweepExpiredPending, {});
    }
  },
});

const resolveWorkflowDeleteCorrelationArgs = { correlationKey: v.string(), engineWorkflowId: v.string() };

/**
 * Resolve a pending delete op. Separate from resolveCorrelation because
 * the delete webhook carries workflowId directly (no nested snapshot).
 */
export async function resolveWorkflowDeleteCorrelation(
  ctx: MutationCtx,
  { correlationKey, engineWorkflowId }: ObjectType<typeof resolveWorkflowDeleteCorrelationArgs>
) {
  const pending = await ctx.db
    .query("pendingWorkflowOperations")
    .withIndex("by_correlation", (q) => q.eq("correlationKey", correlationKey))
    .first();
  if (pending) {
    await ctx.db.delete(pending._id);
  }
  await ctx.db.insert("completedWorkflowOperations", {
    correlationKey,
    engineWorkflowId,
    op: "delete",
    completedAt: Date.now(),
  });
}
