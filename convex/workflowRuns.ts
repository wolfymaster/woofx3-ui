import { getAuthUserId } from "@convex-dev/auth/server";
import { type ObjectType, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx, type QueryCtx, query } from "./_generated/server";
import { cleanupBatchSize, cleanupBatchSizeArg } from "./lib/cleanupBatch";
import { isFailureStatus } from "./lib/engineAlertLifecycle";
import { hasRecordedTriggerEvent } from "./lib/runTriggerEvent";
import { getInstanceMembership } from "./lib/teamAccess";

/**
 * Milliseconds for an engine timestamp. Go marshals nanosecond precision, which
 * not every JavaScript engine parses, so the fraction is trimmed first.
 */
function engineTime(value: string | undefined): number {
  if (!value) {
    return Number.NaN;
  }
  return Date.parse(value.replace(/(\.\d{3})\d+/, "$1"));
}

/**
 * Whether an incoming snapshot is at least as new as the stored row.
 *
 * Webhooks arrive at-least-once and in any order, so a snapshot of a run still
 * running can land after the one recording its completion. Applying it would
 * rewind the run to `running` for good. When either time cannot be read the
 * snapshot is applied: a stale row is recoverable, a dropped one is not.
 */
function isAtLeastAsNew(incoming: string, stored: string | undefined): boolean {
  const next = engineTime(incoming);
  const current = engineTime(stored);
  if (Number.isNaN(next) || Number.isNaN(current)) {
    return true;
  }
  return next >= current;
}
const runSnapshot = v.object({
  id: v.string(),
  workflowId: v.string(),
  status: v.string(),
  triggeredBy: v.optional(v.string()),
  triggerEvent: v.optional(v.string()),
  dryRun: v.optional(v.boolean()),
  error: v.optional(v.string()),
  startedAt: v.optional(v.string()),
  completedAt: v.optional(v.string()),
  createdAt: v.string(),
  updatedAt: v.string(),
});

const stepSnapshot = v.object({
  id: v.string(),
  executionId: v.string(),
  taskId: v.string(),
  name: v.optional(v.string()),
  status: v.string(),
  attempt: v.number(),
  stepIndex: v.number(),
  inputs: v.optional(v.string()),
  outputs: v.optional(v.string()),
  error: v.optional(v.string()),
  startedAt: v.optional(v.string()),
  completedAt: v.optional(v.string()),
  durationMs: v.optional(v.number()),
  createdAt: v.string(),
  updatedAt: v.string(),
});

/**
 * Whether the signed-in user may read this instance's history.
 *
 * Run history carries trigger events and resolved step parameters, which can
 * include viewer names and message text, so it is gated exactly like the
 * workflow definitions it describes.
 */
async function canRead(ctx: QueryCtx, instanceId: Id<"instances">): Promise<boolean> {
  const userId = await getAuthUserId(ctx);
  if (!userId) {
    return false;
  }
  return (await getInstanceMembership(ctx, instanceId, userId)) !== null;
}

/**
 * A workflow's display name, or undefined when the definition has not been
 * mirrored into Convex yet or carries no name. The UI falls back to the id.
 */
async function workflowName(
  ctx: QueryCtx,
  instanceId: Id<"instances">,
  engineWorkflowId: string
): Promise<string | undefined> {
  const workflow: Doc<"workflows"> | null = await ctx.db
    .query("workflows")
    .withIndex("by_engine_id", (q) => q.eq("instanceId", instanceId).eq("engineWorkflowId", engineWorkflowId))
    .first();
  const name = (workflow?.definition as { name?: unknown } | undefined)?.name;
  return typeof name === "string" && name.length > 0 ? name : undefined;
}

const RUN_ALERT_LIMIT = 50;

/** One run with its steps in the order the engine executed them, and the alerts it published. */
export const runWithSteps = query({
  args: {
    instanceId: v.id("instances"),
    engineRunId: v.string(),
  },
  handler: async (ctx, { instanceId, engineRunId }) => {
    if (!(await canRead(ctx, instanceId))) {
      return null;
    }

    const run = await ctx.db
      .query("workflowRuns")
      .withIndex("by_engine_id", (q) => q.eq("engineRunId", engineRunId))
      .first();
    // Scoped after the lookup rather than in the index: engine run ids are
    // UUIDs, but a row belonging to another instance must never be returned
    // just because its id was guessed or pasted.
    if (!run || run.instanceId !== instanceId) {
      return null;
    }

    const steps = await ctx.db
      .query("workflowRunSteps")
      .withIndex("by_run", (q) => q.eq("runId", engineRunId))
      .collect();

    // `workflowId` on an alert row is the execution that published it. A run
    // publishes a handful of alerts at most; the bound only guards a loop.
    const alerts = await ctx.db
      .query("engineAlerts")
      .withIndex("by_instance_workflow", (q) => q.eq("instanceId", instanceId).eq("workflowId", engineRunId))
      .take(RUN_ALERT_LIMIT);

    return {
      run: { ...run, workflowName: await workflowName(ctx, instanceId, run.workflowId) },
      steps,
      alerts: alerts.map((alert) => ({
        engineAlertId: alert.engineAlertId,
        status: alert.status,
        payload: alert.payload,
        error: alert.error,
        dispatchedAt: alert.dispatchedAt,
        playedAt: alert.playedAt,
        completedAt: alert.completedAt,
        engineCreatedAt: alert.engineCreatedAt,
        unconfirmedAt: alert.unconfirmedAt,
      })),
    };
  },
});

const WORKFLOW_RUNS_DEFAULT_LIMIT = 25;
const WORKFLOW_RUNS_MAX_LIMIT = 100;

/** The alerts of each listed run are read whole, payload included, so a long list reads only its first few. */
const LISTED_RUN_ALERT_LIMIT = 5;

/**
 * An alert the run sent that never played. The run itself still completes: its step is done once
 * the alert is on its way to the overlay.
 */
async function failedAlertOf(
  ctx: QueryCtx,
  instanceId: Id<"instances">,
  engineRunId: string
): Promise<{ error: string | undefined } | undefined> {
  const alerts = await ctx.db
    .query("engineAlerts")
    .withIndex("by_instance_workflow", (q) => q.eq("instanceId", instanceId).eq("workflowId", engineRunId))
    .take(LISTED_RUN_ALERT_LIMIT);
  const failed = alerts.find((alert) => isFailureStatus(alert.status));
  return failed && { error: failed.error };
}

/**
 * One workflow's recorded runs, newest first, as list rows. The trigger event
 * itself is left to `runWithSteps`: it can be large, and a list only needs to
 * know whether there is one to replay.
 */
export const listForWorkflow = query({
  args: {
    instanceId: v.id("instances"),
    workflowId: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { instanceId, workflowId, limit }) => {
    if (!(await canRead(ctx, instanceId))) {
      return [];
    }
    const take = Math.min(Math.max(1, Math.floor(limit ?? WORKFLOW_RUNS_DEFAULT_LIMIT)), WORKFLOW_RUNS_MAX_LIMIT);
    const runs = await ctx.db
      .query("workflowRuns")
      .withIndex("by_instance_workflow", (q) => q.eq("instanceId", instanceId).eq("workflowId", workflowId))
      .order("desc")
      .take(take);
    const failedAlerts = await Promise.all(runs.map((run) => failedAlertOf(ctx, instanceId, run.engineRunId)));
    return runs.map((run, index) => ({
      _id: run._id,
      engineRunId: run.engineRunId,
      status: run.status,
      triggeredBy: run.triggeredBy,
      error: run.error,
      startedAt: run.startedAt,
      completedAt: run.completedAt,
      hasTriggerEvent: hasRecordedTriggerEvent(run.triggerEvent),
      dryRun: run.dryRun === true,
      failedAlert: failedAlerts[index],
    }));
  },
});

const recordRunFromWebhookArgs = {
  instanceId: v.id("instances"),
  run: runSnapshot,
};

export async function recordRunFromWebhook(
  ctx: MutationCtx,
  { instanceId, run }: ObjectType<typeof recordRunFromWebhookArgs>
) {
  const row = {
    instanceId,
    engineRunId: run.id,
    workflowId: run.workflowId,
    status: run.status,
    triggeredBy: run.triggeredBy,
    triggerEvent: run.triggerEvent,
    dryRun: run.dryRun,
    error: run.error,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    engineCreatedAt: run.createdAt,
    engineUpdatedAt: run.updatedAt,
    createdAt: Date.now(),
  };

  const existing = await ctx.db
    .query("workflowRuns")
    .withIndex("by_engine_id", (q) => q.eq("engineRunId", run.id))
    .first();

  if (existing) {
    if (isAtLeastAsNew(run.updatedAt, existing.engineUpdatedAt)) {
      await ctx.db.patch(existing._id, row);
    }
  } else {
    await ctx.db.insert("workflowRuns", row);
  }
}

const updateRunFromWebhookArgs = {
  instanceId: v.id("instances"),
  run: runSnapshot,
};

export async function updateRunFromWebhook(
  ctx: MutationCtx,
  { instanceId, run }: ObjectType<typeof updateRunFromWebhookArgs>
) {
  const existing = await ctx.db
    .query("workflowRuns")
    .withIndex("by_engine_id", (q) => q.eq("engineRunId", run.id))
    .first();

  const patch = {
    status: run.status,
    error: run.error,
    completedAt: run.completedAt,
    triggeredBy: run.triggeredBy,
    triggerEvent: run.triggerEvent,
    dryRun: run.dryRun,
    engineUpdatedAt: run.updatedAt,
  };

  if (existing) {
    if (isAtLeastAsNew(run.updatedAt, existing.engineUpdatedAt)) {
      await ctx.db.patch(existing._id, patch);
    }
    return;
  }

  // The settle arrived before the record. The outbox is at-least-once and
  // unordered, so insert what we have rather than dropping the run: a run
  // that only ever shows its outcome is better than one that vanishes.
  await ctx.db.insert("workflowRuns", {
    instanceId,
    engineRunId: run.id,
    workflowId: run.workflowId,
    startedAt: run.startedAt,
    engineCreatedAt: run.createdAt,
    createdAt: Date.now(),
    ...patch,
  });
}

const recordRunStepFromWebhookArgs = {
  instanceId: v.id("instances"),
  step: stepSnapshot,
};

export async function recordRunStepFromWebhook(
  ctx: MutationCtx,
  { instanceId, step }: ObjectType<typeof recordRunStepFromWebhookArgs>
) {
  const row = {
    instanceId,
    engineStepId: step.id,
    runId: step.executionId,
    taskId: step.taskId,
    name: step.name,
    status: step.status,
    attempt: step.attempt,
    stepIndex: step.stepIndex,
    inputs: step.inputs,
    outputs: step.outputs,
    error: step.error,
    startedAt: step.startedAt,
    completedAt: step.completedAt,
    durationMs: step.durationMs,
    engineCreatedAt: step.createdAt,
    engineUpdatedAt: step.updatedAt,
    createdAt: Date.now(),
  };

  // Keyed on the attempt, not the step's id: a repeated report of an attempt
  // Postgres already stored arrives carrying a different id than the one the
  // row kept. Matching on (run, task, attempt) collapses copies into the one
  // row the Postgres unique index also enforces.
  const existing = await ctx.db
    .query("workflowRunSteps")
    .withIndex("by_attempt", (q) =>
      q.eq("runId", step.executionId).eq("taskId", step.taskId).eq("attempt", step.attempt)
    )
    .first();

  if (existing) {
    if (isAtLeastAsNew(step.updatedAt, existing.engineUpdatedAt)) {
      await ctx.db.patch(existing._id, row);
    }
  } else {
    await ctx.db.insert("workflowRunSteps", row);
  }
}

/** How long run history is kept, counted from when Convex first stored the run. */
export const WORKFLOW_RUN_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Runs one cleanup pass deletes, each with its steps; a full batch schedules
 * the next pass at once. Smaller than other cleanups because each run brings
 * its steps with it.
 */
export const WORKFLOW_RUN_CLEANUP_BATCH = 50;

/**
 * Deletes a run and its steps. Steps are keyed by the engine's run id, which
 * is only unique within one engine, so they are matched on the instance too.
 */
async function deleteRunWithSteps(ctx: MutationCtx, run: Doc<"workflowRuns">): Promise<void> {
  const steps = await ctx.db
    .query("workflowRunSteps")
    .withIndex("by_run", (q) => q.eq("runId", run.engineRunId))
    .collect();
  for (const step of steps) {
    if (step.instanceId === run.instanceId) {
      await ctx.db.delete(step._id);
    }
  }
  await ctx.db.delete(run._id);
}

/**
 * Deletes runs past `WORKFLOW_RUN_RETENTION_MS`, oldest first, with their
 * steps. Runs on a daily cron (see crons.ts) and continues in further passes
 * until a batch comes back short.
 */
export const cleanupOld = internalMutation({
  args: { batchSize: cleanupBatchSizeArg },
  handler: async (ctx, args) => {
    const batchSize = cleanupBatchSize(args.batchSize, WORKFLOW_RUN_CLEANUP_BATCH);
    const cutoff = Date.now() - WORKFLOW_RUN_RETENTION_MS;
    const old = await ctx.db
      .query("workflowRuns")
      .withIndex("by_creation_time", (q) => q.lt("_creationTime", cutoff))
      .take(batchSize);
    for (const run of old) {
      await deleteRunWithSteps(ctx, run);
    }
    if (old.length === batchSize) {
      await ctx.scheduler.runAfter(0, internal.workflowRuns.cleanupOld, { batchSize: args.batchSize });
    }
    return old.length;
  },
});

/** Steps one orphan-step cleanup pass reads; a pass that is not the last schedules the next at once. */
export const WORKFLOW_RUN_STEP_CLEANUP_BATCH = 200;

/**
 * Deletes steps past `WORKFLOW_RUN_RETENTION_MS` whose run never arrived.
 * Steps can land before their run, and `cleanupOld` reaches steps only
 * through a run, so a step whose run was never recorded would be kept
 * forever. An old step whose run does exist is left to that run's cleanup;
 * because such steps stay in the index, passes walk it with a cursor rather
 * than re-reading from the front. Runs on a daily cron (see crons.ts) and
 * chains passes until the cursor reaches the end of the index.
 *
 * A cursor is valid only for the exact query that produced it, range bound
 * included, so a chained pass reuses the first pass's cutoff instead of
 * reading the clock again.
 */
export const cleanupOrphanSteps = internalMutation({
  args: {
    next: v.optional(v.object({ cursor: v.string(), cutoff: v.number() })),
    batchSize: cleanupBatchSizeArg,
  },
  handler: async (ctx, args) => {
    const batchSize = cleanupBatchSize(args.batchSize, WORKFLOW_RUN_STEP_CLEANUP_BATCH);
    const cutoff = args.next?.cutoff ?? Date.now() - WORKFLOW_RUN_RETENTION_MS;
    const cursor = args.next?.cursor ?? null;
    const page = await ctx.db
      .query("workflowRunSteps")
      .withIndex("by_creation_time", (q) => q.lt("_creationTime", cutoff))
      .paginate({ cursor, numItems: batchSize });
    let deleted = 0;
    for (const step of page.page) {
      const runs = await ctx.db
        .query("workflowRuns")
        .withIndex("by_engine_id", (q) => q.eq("engineRunId", step.runId))
        .collect();
      if (!runs.some((run) => run.instanceId === step.instanceId)) {
        await ctx.db.delete(step._id);
        deleted++;
      }
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.workflowRuns.cleanupOrphanSteps, {
        next: { cursor: page.continueCursor, cutoff },
        batchSize: args.batchSize,
      });
    }
    return deleted;
  },
});

/**
 * Deletes every run of a deleted instance, with its steps, in passes that
 * continue while a batch comes back full. Scheduled by
 * instances.deleteInstanceData, so a long history never pushes the instance
 * delete past Convex per-mutation limits.
 */
export const deleteForInstance = internalMutation({
  args: { instanceId: v.id("instances") },
  handler: async (ctx, { instanceId }) => {
    const runs = await ctx.db
      .query("workflowRuns")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .take(WORKFLOW_RUN_CLEANUP_BATCH);
    for (const run of runs) {
      await deleteRunWithSteps(ctx, run);
    }
    if (runs.length === WORKFLOW_RUN_CLEANUP_BATCH) {
      await ctx.scheduler.runAfter(0, internal.workflowRuns.deleteForInstance, { instanceId });
    }
  },
});
