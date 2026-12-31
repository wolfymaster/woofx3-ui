import { getAuthUserId } from "@convex-dev/auth/server";
import { escapeDollarKeys, unescapeDollarKeys } from "@shared/dollar-keys";
import { UNRECORDED_ORIGIN } from "@shared/manual-run-origin";
import { appendSteps } from "@shared/workflow-merge";
import {
  buildTriggerOptions,
  type CancelWorkflowResult,
  type TriggerWorkflowOptions,
  type TriggerWorkflowResponse,
  type UnmetTriggerCondition,
} from "@shared/workflow-test-run";
import type { WorkflowDefinition } from "@woofx3/api";
import type { RpcTarget } from "@woofx3/api/client";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { type ActionCtx, action, internalAction } from "./_generated/server";
import { CORRELATION_TIMEOUT_MS, nextPollDelayMs } from "./lib/completionPolling";
import { createEngineRpcSession, type EngineApi } from "./lib/engineInstanceUrl";
import { manualRunOrigin } from "./lib/manualRunOrigin";
import { logger } from "./logger";

/** The slice of the engine API test runs use. */
interface TestRunEngineApi extends RpcTarget {
  triggerWorkflowByName(
    workflowNameOrId: string,
    parameters?: Record<string, string>,
    userId?: string,
    triggerId?: string,
    triggeredBy?: string,
    options?: TriggerWorkflowOptions
  ): Promise<TriggerWorkflowResponse>;
  cancelWorkflow(executionId: string, reason?: string): Promise<CancelWorkflowResult>;
}

/**
 * The engine accepted a change but its webhook echo did not arrive in time.
 * The change may still land: the echo is only late, not refused.
 */
export class EngineConfirmationTimeout extends Error {
  constructor() {
    super("Engine did not confirm the change within 10s");
    this.name = "EngineConfirmationTimeout";
  }
}

/**
 * Poll the completedWorkflowOperations table for the webhook echo that
 * matches a given correlationKey. Resolves with the engineWorkflowId the
 * engine reported, or throws if the engine fails to confirm within 10s.
 */
async function waitForCompletion(ctx: ActionCtx, correlationKey: string): Promise<string> {
  const deadline = Date.now() + CORRELATION_TIMEOUT_MS;
  for (let polls = 1; ; polls++) {
    const row = await ctx.runQuery(internal.workflowInternal.findCompletion, { correlationKey });
    if (row) {
      return row.engineWorkflowId;
    }
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new EngineConfirmationTimeout();
    }
    // The last wait is cut short so the final look lands on the deadline
    // rather than past it.
    await new Promise((r) => setTimeout(r, Math.min(nextPollDelayMs(polls), remaining)));
  }
}

export type InstanceContext = {
  url: string;
  clientId: string;
  clientSecret: string;
};

async function requireInstanceContext(ctx: ActionCtx, instanceId: Id<"instances">): Promise<InstanceContext> {
  const userId = await getAuthUserId(ctx);
  if (!userId) {
    throw new Error("Not authenticated");
  }
  const bundle = await ctx.runQuery(internal.workflowCatalogContext.catalogContextForUser, {
    instanceId,
    userId,
  });
  if (!bundle) {
    throw new Error("Not authorized or instance not found");
  }
  if (!bundle.clientId || !bundle.clientSecret) {
    throw new Error("Instance is not registered with the engine");
  }
  return {
    url: bundle.url,
    clientId: bundle.clientId,
    clientSecret: bundle.clientSecret,
  };
}

/** Must match assertValidWorkflowDefinition in the engine's api/src/workflow/validate-definition.ts. */
const REFUSED_DEFINITION = "Invalid workflow definition: ";

/**
 * The engine's reasons for refusing a definition name the setting to put right, so the person
 * saving it has to see them. Convex hides the text of any other kind of error in production.
 */
export function refusalForClient(error: unknown): unknown {
  return error instanceof Error && error.message.startsWith(REFUSED_DEFINITION)
    ? new ConvexError(error.message.slice(REFUSED_DEFINITION.length))
    : error;
}

/**
 * Create a workflow in the engine and wait up to 10s for the webhook echo that
 * mirrors it into Convex, returning the engine-minted id. The caller has
 * already authorized the instance. Every path that creates a workflow goes
 * through here, so they all get the same confirmation and mirroring. A caller
 * that must recognise a late echo passes its own correlation key.
 */
export async function createWorkflowInEngine(
  ctx: ActionCtx,
  instanceId: Id<"instances">,
  instance: InstanceContext,
  definition: Omit<WorkflowDefinition, "id">,
  correlationKey: string = crypto.randomUUID()
): Promise<string> {
  await ctx.runMutation(internal.workflowInternal.insertPending, {
    correlationKey,
    instanceId,
    op: "create",
    expiresAt: Date.now() + CORRELATION_TIMEOUT_MS + 5_000,
  });

  const rpc = createEngineRpcSession<EngineApi>(instance.url, instance.clientId, instance.clientSecret);
  try {
    await rpc.createWorkflow({
      definition,
      correlationKey,
    });
  } catch (error) {
    throw refusalForClient(error);
  }

  return waitForCompletion(ctx, correlationKey);
}

/**
 * Create a workflow in the engine from a canonical WorkflowDefinition.
 * Waits for the engine's webhook echo before returning, so the caller
 * receives the engine-minted id before navigating.
 */
export const createFromDefinition = action({
  args: {
    instanceId: v.id("instances"),
    definition: v.any(), // Omit<WorkflowDefinition, "id">
  },
  handler: async (ctx, { instanceId, definition }): Promise<{ engineWorkflowId: string }> => {
    const bundle = await requireInstanceContext(ctx, instanceId);
    const engineDefinition = unescapeDollarKeys(definition) as Omit<WorkflowDefinition, "id">;
    const engineWorkflowId = await createWorkflowInEngine(ctx, instanceId, bundle, engineDefinition);
    return { engineWorkflowId };
  },
});

type UpdateOutcome =
  | { conflict: false; engineWorkflowId: string; revision?: number }
  | { conflict: true; definition: unknown; revision?: number };

/**
 * Replace an engine workflow's definition. Waits for the engine's webhook echo
 * before returning, unless the engine refused the update as made from an older
 * copy: then nothing changed and no echo is coming.
 */
export async function updateWorkflowInEngine(
  ctx: ActionCtx,
  instanceId: Id<"instances">,
  instance: InstanceContext,
  engineWorkflowId: string,
  engineDefinition: WorkflowDefinition,
  expectedRevision?: number,
  correlationKey: string = crypto.randomUUID()
): Promise<UpdateOutcome> {
  await ctx.runMutation(internal.workflowInternal.insertPending, {
    correlationKey,
    instanceId,
    op: "update",
    expiresAt: Date.now() + CORRELATION_TIMEOUT_MS + 5_000,
  });

  const rpc = createEngineRpcSession<EngineApi>(instance.url, instance.clientId, instance.clientSecret);
  let updated: Awaited<ReturnType<EngineApi["updateWorkflow"]>>;
  try {
    updated = await rpc.updateWorkflow(engineWorkflowId, {
      definition: engineDefinition,
      correlationKey,
      expectedRevision,
    });
  } catch (error) {
    throw refusalForClient(error);
  }
  if (updated !== null && "conflict" in updated) {
    return {
      conflict: true,
      definition: escapeDollarKeys(updated.current.definition),
      revision: updated.current.revision,
    };
  }

  const result = await waitForCompletion(ctx, correlationKey);
  return { conflict: false, engineWorkflowId: result, revision: updated?.revision };
}

/**
 * Extend the workflow an install found on an existing trigger: its id, name,
 * trigger and order stay put, and only its steps grow. A concurrent edit is a
 * failure here — the claim is released so the install can be tried again,
 * never turned into a second workflow.
 */
export async function appendWorkflowSteps(
  ctx: ActionCtx,
  instanceId: Id<"instances">,
  instance: InstanceContext,
  workflow: { id: string; definition: WorkflowDefinition },
  tasks: readonly Record<string, unknown>[],
  correlationKey?: string
): Promise<string> {
  const definition = {
    ...workflow.definition,
    id: workflow.id,
    tasks: appendSteps(workflow.definition.tasks as unknown as readonly Record<string, unknown>[], tasks),
  } as unknown as WorkflowDefinition;
  const outcome = await updateWorkflowInEngine(
    ctx,
    instanceId,
    instance,
    workflow.id,
    definition,
    undefined,
    correlationKey
  );
  if (outcome.conflict) {
    throw new Error("The trigger changed while the item was installing. Try again.");
  }
  return outcome.engineWorkflowId;
}

/**
 * Update an existing workflow's definition in the engine. Waits for the
 * engine's webhook echo before returning, unless the engine refused the update
 * as made from an older copy: then nothing changed and no echo is coming.
 */
export const updateFromDefinition = action({
  args: {
    instanceId: v.id("instances"),
    engineWorkflowId: v.string(),
    definition: v.any(), // WorkflowDefinition
    expectedRevision: v.optional(v.number()),
  },
  handler: async (ctx, { instanceId, engineWorkflowId, definition, expectedRevision }): Promise<UpdateOutcome> => {
    const bundle = await requireInstanceContext(ctx, instanceId);
    const engineDefinition = unescapeDollarKeys(definition) as WorkflowDefinition;
    return updateWorkflowInEngine(ctx, instanceId, bundle, engineWorkflowId, engineDefinition, expectedRevision);
  },
});

/**
 * Delete a workflow from the engine. Waits for the engine's webhook echo
 * before returning.
 */
export const deleteByEngineId = action({
  args: {
    instanceId: v.id("instances"),
    engineWorkflowId: v.string(),
  },
  handler: async (ctx, { instanceId, engineWorkflowId }): Promise<{ deleted: true }> => {
    const bundle = await requireInstanceContext(ctx, instanceId);
    const correlationKey = crypto.randomUUID();

    await ctx.runMutation(internal.workflowInternal.insertPending, {
      correlationKey,
      instanceId,
      op: "delete",
      expiresAt: Date.now() + CORRELATION_TIMEOUT_MS + 5_000,
    });

    const rpc = createEngineRpcSession<EngineApi>(bundle.url, bundle.clientId, bundle.clientSecret);
    await rpc.deleteWorkflow(engineWorkflowId, correlationKey);

    await waitForCompletion(ctx, correlationKey);
    return { deleted: true };
  },
});

/**
 * Ask the engine to run a workflow, matched by id or by name.
 *
 * Returns the correlation key immediately rather than waiting, unlike the CRUD
 * actions above. A run's outcome is not a webhook echo confirming a change; it
 * is a lifecycle that arrives in `transientEvents` under this key. Callers
 * subscribe with `api.transientEvents.get` and watch the run from there.
 *
 * `origin` decides whether the run is written to the history; see
 * lib/manualRunOrigin.ts.
 */
export const trigger = action({
  args: {
    instanceId: v.id("instances"),
    workflowNameOrId: v.string(),
    parameters: v.optional(v.record(v.string(), v.string())),
    origin: v.optional(manualRunOrigin),
    // Test-run options; see shared/workflow-test-run.ts. Sent only to engines that advertise workflow.testRunOptions.
    options: v.optional(
      v.object({
        triggerData: v.optional(v.record(v.string(), v.any())),
        platform: v.optional(v.string()),
        skipConditions: v.optional(v.boolean()),
        dryRun: v.optional(v.boolean()),
      })
    ),
  },
  handler: async (ctx, { instanceId, workflowNameOrId, parameters, origin, options }): Promise<TriggerResult> => {
    const built = buildTriggerOptions(options ?? {});
    if (!built.ok) {
      throw new Error(built.error);
    }
    const bundle = await requireInstanceContext(ctx, instanceId);
    // Minted before the call, so a caller can subscribe to the outcome before
    // the run exists -- and so a lost response cannot strand a run whose
    // result nobody can then find.
    const triggerId = crypto.randomUUID();
    const hasOptions = Object.keys(built.options).length > 0;

    const rpc = createEngineRpcSession<TestRunEngineApi>(bundle.url, bundle.clientId, bundle.clientSecret);
    const response = await rpc.triggerWorkflowByName(
      workflowNameOrId,
      parameters ?? {},
      undefined,
      triggerId,
      origin ?? UNRECORDED_ORIGIN,
      hasOptions ? built.options : undefined
    );

    return {
      triggerId,
      status: response.status,
      executionId: response.executionId || null,
      unmetConditions: response.unmetConditions ?? [],
      dryRun: response.dryRun === true,
    };
  },
});

interface TriggerResult {
  triggerId: string;
  /** `requested`, `started` or `conditions_not_met`; see shared/workflow-test-run.ts. */
  status: string;
  /** Set when the engine answered with the run it started. */
  executionId: string | null;
  unmetConditions: UnmetTriggerCondition[];
  dryRun: boolean;
}

/**
 * Run a recorded workflow run again, whole or from one of its steps.
 *
 * Returns the correlation key at once, like `trigger`. The replay's progress
 * arrives in transientEvents under it, and a refusal arrives there as a failure
 * carrying the engine's reason. Whether the replay is written to the history
 * follows `origin`, as for `trigger`.
 */
export const replay = action({
  args: {
    instanceId: v.id("instances"),
    engineRunId: v.string(),
    fromTaskId: v.optional(v.string()),
    origin: v.optional(manualRunOrigin),
  },
  handler: async (ctx, { instanceId, engineRunId, fromTaskId, origin }): Promise<{ triggerId: string }> => {
    const bundle = await requireInstanceContext(ctx, instanceId);
    const triggerId = crypto.randomUUID();

    const rpc = createEngineRpcSession<EngineApi>(bundle.url, bundle.clientId, bundle.clientSecret);
    await rpc.replayWorkflowRun(engineRunId, fromTaskId, triggerId, origin ?? UNRECORDED_ORIGIN);

    return { triggerId };
  },
});

/**
 * Stop a recorded run. The engine stops it, reports its settled status back
 * through the usual run webhooks, and answers with an `outcome`.
 */
export const cancelRun = action({
  args: {
    instanceId: v.id("instances"),
    engineRunId: v.string(),
  },
  handler: async (ctx, { instanceId, engineRunId }): Promise<CancelRunResult> => {
    const bundle = await requireInstanceContext(ctx, instanceId);

    const rpc = createEngineRpcSession<TestRunEngineApi>(bundle.url, bundle.clientId, bundle.clientSecret);
    const result = await rpc.cancelWorkflow(engineRunId, "Cancelled from the dashboard");
    if (result?.outcome !== "cancelled" && result?.outcome !== "already_finished") {
      throw new ConvexError("Couldn't cancel the run. Try again.");
    }
    return { outcome: result.outcome, status: result.status };
  },
});

interface CancelRunResult {
  outcome: CancelWorkflowResult["outcome"];
  status: string;
}

/**
 * Toggle a workflow's enabled state on the engine. Waits for the engine's
 * webhook echo before returning.
 */
/**
 * Turn a workflow on or off in the engine and wait for the webhook echo that
 * mirrors the change. The caller has already authorized the instance.
 */
export async function setWorkflowEnabledInEngine(
  ctx: ActionCtx,
  instanceId: Id<"instances">,
  instance: InstanceContext,
  engineWorkflowId: string,
  isEnabled: boolean
): Promise<void> {
  const correlationKey = crypto.randomUUID();
  await ctx.runMutation(internal.workflowInternal.insertPending, {
    correlationKey,
    instanceId,
    op: "update",
    expiresAt: Date.now() + CORRELATION_TIMEOUT_MS + 5_000,
  });

  const rpc = createEngineRpcSession<EngineApi>(instance.url, instance.clientId, instance.clientSecret);
  await rpc.setWorkflowEnabled(engineWorkflowId, isEnabled, correlationKey);

  await waitForCompletion(ctx, correlationKey);
}

/**
 * Delays before asking again when an enable fails. A new engine may still be
 * settling after its first module installs, and nothing else would ever turn
 * these workflows on: the ledger already counts them as installed.
 */
const ENABLE_RETRY_DELAYS_MS = [5_000, 30_000, 2 * 60_000] as const;

/**
 * Give a workflow that a starter pack or an import just created the enabled
 * state it should have. The engine creates every workflow off, so this runs
 * from the ledger that records the create's echo (lib/starterPackLedger.ts,
 * lib/setupImportLedger.ts), once per create whether the echo came in time or
 * late. A late confirmation is not a failure: the engine accepted the change,
 * and its echo updates the mirror when it lands.
 */
export const applyEnabledAfterCreate = internalAction({
  args: {
    instanceId: v.id("instances"),
    engineWorkflowId: v.string(),
    isEnabled: v.boolean(),
    failedAttempts: v.optional(v.number()),
  },
  handler: async (ctx, { instanceId, engineWorkflowId, isEnabled, failedAttempts = 0 }): Promise<void> => {
    const bundle = await ctx.runQuery(internal.engineSyncInternal.getInstanceBundle, { instanceId });
    if (!bundle) {
      throw new Error(`Instance ${instanceId} is not registered with an engine`);
    }
    try {
      await setWorkflowEnabledInEngine(ctx, instanceId, bundle, engineWorkflowId, isEnabled);
    } catch (err) {
      if (err instanceof EngineConfirmationTimeout) {
        logger.warn("workflowActions: a created workflow's enabled state was not confirmed in time", {
          instanceId,
          engineWorkflowId,
          isEnabled,
        });
        return;
      }
      const delay = ENABLE_RETRY_DELAYS_MS[failedAttempts];
      if (delay === undefined) {
        throw err;
      }
      logger.warn("workflowActions: setting a created workflow's enabled state failed; retrying", {
        instanceId,
        engineWorkflowId,
        isEnabled,
        failedAttempts,
      });
      await ctx.scheduler.runAfter(delay, internal.workflowActions.applyEnabledAfterCreate, {
        instanceId,
        engineWorkflowId,
        isEnabled,
        failedAttempts: failedAttempts + 1,
      });
    }
  },
});

export const setEnabled = action({
  args: {
    instanceId: v.id("instances"),
    engineWorkflowId: v.string(),
    isEnabled: v.boolean(),
  },
  handler: async (ctx, { instanceId, engineWorkflowId, isEnabled }): Promise<{ isEnabled: boolean }> => {
    const bundle = await requireInstanceContext(ctx, instanceId);
    await setWorkflowEnabledInEngine(ctx, instanceId, bundle, engineWorkflowId, isEnabled);
    return { isEnabled };
  },
});
