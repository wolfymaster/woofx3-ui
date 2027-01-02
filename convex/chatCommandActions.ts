import { getAuthUserId } from "@convex-dev/auth/server";
import { commandWordKey, duplicateCommandMessage, findCommandWithSameWord } from "@shared/command-names";
import { escapeDollarKeys, unescapeDollarKeys } from "@shared/dollar-keys";
import type { ActionStep, CreateCommandInput } from "@woofx3/api";
import type { TaskDefinition } from "@woofx3/api/workflow-definition";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { type ActionCtx, action } from "./_generated/server";
import { createEngineRpcSession, type EngineApi } from "./lib/engineInstanceUrl";

// Chat commands and their permission groups are engine-authoritative (see
// docs/services/api/chat-commands.md in the woofx3 engine repo). Every write here
// calls the engine RPC first, then immediately mirrors the engine's own
// response into the local read cache (convex/chatCommands.ts /
// convex/chatCommandGroups.ts) so the calling browser sees its own change
// right away without waiting on the command.*/group.* webhooks — those
// webhooks exist purely to pick up changes made from other sessions.

type InstanceContext = {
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

/**
 * A command's actions. `v.any()` per step because a step's `parameters` are
 * whatever the action declares, and because `$ref` arrives escaped (see
 * shared/dollar-keys.ts). The engine validates the list on save -- it is the only
 * party that knows which actions exist.
 */
const actionsValidator = v.array(v.any());
/**
 * The tasks of a command's workflow, escaped the same way. Validated by the
 * engine against the same rules a saved workflow is held to.
 */
const stepsValidator = v.array(v.any());
const visibilityValidator = v.union(v.literal("public"), v.literal("restricted"));

export type NewCommand = Omit<CreateCommandInput, "correlationKey">;

/**
 * Refuses a word another command already answers to, whatever its case. The engine's own
 * list is read rather than the Convex cache, which can lag a write made from elsewhere.
 */
async function requireUnusedCommandWord(
  instance: InstanceContext,
  command: string,
  savingEngineCommandId: string | null
): Promise<void> {
  // An engine session is spent by its first await, so the check opens its own and the save needs another.
  const rpc = createEngineRpcSession<EngineApi>(instance.url, instance.clientId, instance.clientSecret);
  const existing = await rpc.listCommands();
  // Keeping a word it already has can't make a clash worse, and a pair created before this
  // check existed must still be editable, so an unchanged word passes.
  const current = existing.find((other) => other.id === savingEngineCommandId);
  if (current && commandWordKey(current.command) === commandWordKey(command)) {
    return;
  }
  const taken = findCommandWithSameWord(existing, command, savingEngineCommandId);
  if (taken) {
    throw new ConvexError<string>(duplicateCommandMessage(taken));
  }
}

/**
 * What a save sends for the command's steps: `steps` when the editor has them,
 * otherwise `actions`, otherwise nothing, which leaves an existing command's
 * steps as they are.
 */
function stepsInput(args: { steps?: unknown[]; actions?: unknown[] }): {
  steps?: TaskDefinition[];
  actions?: ActionStep[];
} {
  if (args.steps !== undefined) {
    return { steps: unescapeDollarKeys(args.steps) as TaskDefinition[] };
  }
  if (args.actions !== undefined) {
    return { actions: unescapeDollarKeys(args.actions) as ActionStep[] };
  }
  return {};
}

/**
 * Create a chat command in the engine and mirror the engine's copy into the
 * read cache, returning its engine id. The caller has already authorized the
 * instance. Every path that creates a command goes through here.
 */
export async function createCommandInEngine(
  ctx: ActionCtx,
  instanceId: Id<"instances">,
  instance: InstanceContext,
  command: NewCommand
): Promise<string> {
  const rpc = createEngineRpcSession<EngineApi>(instance.url, instance.clientId, instance.clientSecret);
  const result = await rpc.createCommand({ ...command, correlationKey: crypto.randomUUID() });

  await ctx.runMutation(internal.chatCommands.upsertFromWebhook, {
    instanceId,
    engineCommandId: result.id,
    command: result.command,
    actions: escapeDollarKeys(result.actions ?? []) as unknown[],
    engineWorkflowId: result.workflowId ?? "",
    workflowError: result.workflowError ?? "",
    steps: escapeDollarKeys(result.steps ?? []) as unknown[],
    cooldown: result.cooldown,
    priority: result.priority,
    enabled: result.enabled,
    visibility: result.visibility,
    groupIds: result.groupIds ?? [],
    usernames: result.usernames ?? [],
    argumentPattern: result.argumentPattern,
    waitingFor: result.waitingFor,
  });

  return result.id;
}

export const createCommand = action({
  args: {
    instanceId: v.id("instances"),
    command: v.string(),
    steps: v.optional(stepsValidator),
    actions: v.optional(actionsValidator),
    cooldown: v.number(),
    priority: v.optional(v.number()),
    enabled: v.boolean(),
    visibility: visibilityValidator,
    groupIds: v.optional(v.array(v.string())),
    usernames: v.optional(v.array(v.string())),
    argumentPattern: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ engineCommandId: string }> => {
    const bundle = await requireInstanceContext(ctx, args.instanceId);
    // stylegate:ignore ANY-CON-005 reason="Only the engine can make the word unique atomically; this check gives a friendly error, and a rare race leaves an editable duplicate."
    await requireUnusedCommandWord(bundle, args.command, null);
    const engineCommandId = await createCommandInEngine(ctx, args.instanceId, bundle, {
      command: args.command,
      ...stepsInput(args),
      cooldown: args.cooldown,
      priority: args.priority,
      enabled: args.enabled,
      visibility: args.visibility,
      groupIds: args.groupIds,
      usernames: args.usernames,
      argumentPattern: args.argumentPattern,
    });
    return { engineCommandId };
  },
});

export const updateCommand = action({
  args: {
    instanceId: v.id("instances"),
    engineCommandId: v.string(),
    command: v.string(),
    steps: v.optional(stepsValidator),
    actions: v.optional(actionsValidator),
    cooldown: v.number(),
    priority: v.number(),
    enabled: v.boolean(),
    visibility: visibilityValidator,
    groupIds: v.optional(v.array(v.string())),
    usernames: v.optional(v.array(v.string())),
    argumentPattern: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ engineCommandId: string }> => {
    const bundle = await requireInstanceContext(ctx, args.instanceId);
    // stylegate:ignore ANY-CON-005 reason="Only the engine can make the word unique atomically; this check gives a friendly error, and a rare race leaves an editable duplicate."
    await requireUnusedCommandWord(bundle, args.command, args.engineCommandId);
    const correlationKey = crypto.randomUUID();

    const rpc = createEngineRpcSession<EngineApi>(bundle.url, bundle.clientId, bundle.clientSecret);
    const result = await rpc.updateCommand(args.engineCommandId, {
      command: args.command,
      ...stepsInput(args),
      cooldown: args.cooldown,
      priority: args.priority,
      enabled: args.enabled,
      visibility: args.visibility,
      groupIds: args.groupIds,
      usernames: args.usernames,
      argumentPattern: args.argumentPattern,
      correlationKey,
    });

    await ctx.runMutation(internal.chatCommands.upsertFromWebhook, {
      instanceId: args.instanceId,
      engineCommandId: result.id,
      command: result.command,
      actions: escapeDollarKeys(result.actions ?? []) as unknown[],
      engineWorkflowId: result.workflowId ?? "",
      workflowError: result.workflowError ?? "",
      steps: escapeDollarKeys(result.steps ?? []) as unknown[],
      cooldown: result.cooldown,
      priority: result.priority,
      enabled: result.enabled,
      visibility: result.visibility,
      groupIds: result.groupIds ?? [],
      usernames: result.usernames ?? [],
      argumentPattern: result.argumentPattern,
      waitingFor: result.waitingFor,
    });

    return { engineCommandId: result.id };
  },
});

export const deleteCommand = action({
  args: {
    instanceId: v.id("instances"),
    engineCommandId: v.string(),
  },
  handler: async (ctx, args): Promise<{ deleted: boolean }> => {
    const bundle = await requireInstanceContext(ctx, args.instanceId);
    const correlationKey = crypto.randomUUID();

    const rpc = createEngineRpcSession<EngineApi>(bundle.url, bundle.clientId, bundle.clientSecret);
    const result = await rpc.deleteCommand(args.engineCommandId, correlationKey);

    if (result.deleted) {
      await ctx.runMutation(internal.chatCommands.deleteFromWebhook, {
        instanceId: args.instanceId,
        engineCommandId: args.engineCommandId,
      });
    }

    return { deleted: result.deleted };
  },
});

/**
 * Run a command as the broadcaster, as though they had typed
 * `!<command> <text>` in chat. The engine applies the command's permissions
 * to the broadcaster's login, so a restricted command the broadcaster is not
 * granted is refused here too.
 */
export const executeCommand = action({
  args: {
    instanceId: v.id("instances"),
    command: v.string(),
    /** Everything after the command word, parsed by the engine like chat input. */
    text: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ success: boolean; message: string }> => {
    const command = args.command.trim().replace(/^!/, "");
    if (!command) {
      throw new Error("Choose a command to run");
    }
    const bundle = await requireInstanceContext(ctx, args.instanceId);
    const broadcaster = await ctx.runQuery(internal.lib.twitchAuth.twitchLoginFor, { instanceId: args.instanceId });
    if (!broadcaster) {
      throw new Error("Connect Twitch in Settings → Integrations to run chat commands");
    }

    const rpc = createEngineRpcSession<EngineApi>(bundle.url, bundle.clientId, bundle.clientSecret);
    return await rpc.executeCommand(command, broadcaster, args.text ?? "");
  },
});

/**
 * Create a command group in the engine and mirror it into the read cache,
 * returning its engine id. The caller has already authorized the instance.
 */
export async function createGroupInEngine(
  ctx: ActionCtx,
  instanceId: Id<"instances">,
  instance: InstanceContext,
  group: { name: string; description?: string }
): Promise<string> {
  const rpc = createEngineRpcSession<EngineApi>(instance.url, instance.clientId, instance.clientSecret);
  const result = await rpc.createGroup({
    name: group.name,
    description: group.description,
    correlationKey: crypto.randomUUID(),
  });

  await ctx.runMutation(internal.chatCommandGroups.upsertFromWebhook, {
    instanceId,
    engineGroupId: result.id,
    name: result.name,
    description: result.description,
    isBuiltIn: result.isBuiltIn,
    engineCreatedAt: result.createdAt,
  });

  return result.id;
}

export const createGroup = action({
  args: {
    instanceId: v.id("instances"),
    name: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ engineGroupId: string }> => {
    const bundle = await requireInstanceContext(ctx, args.instanceId);
    const engineGroupId = await createGroupInEngine(ctx, args.instanceId, bundle, {
      name: args.name,
      description: args.description,
    });
    return { engineGroupId };
  },
});

export const updateGroup = action({
  args: {
    instanceId: v.id("instances"),
    engineGroupId: v.string(),
    name: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ engineGroupId: string }> => {
    const bundle = await requireInstanceContext(ctx, args.instanceId);
    const correlationKey = crypto.randomUUID();

    const rpc = createEngineRpcSession<EngineApi>(bundle.url, bundle.clientId, bundle.clientSecret);
    const result = await rpc.updateGroup(args.engineGroupId, {
      name: args.name,
      description: args.description,
      correlationKey,
    });

    await ctx.runMutation(internal.chatCommandGroups.upsertFromWebhook, {
      instanceId: args.instanceId,
      engineGroupId: result.id,
      name: result.name,
      description: result.description,
      isBuiltIn: result.isBuiltIn,
      engineCreatedAt: result.createdAt,
    });

    return { engineGroupId: result.id };
  },
});

export const deleteGroup = action({
  args: {
    instanceId: v.id("instances"),
    engineGroupId: v.string(),
  },
  handler: async (ctx, args): Promise<{ deleted: boolean }> => {
    const bundle = await requireInstanceContext(ctx, args.instanceId);
    const correlationKey = crypto.randomUUID();

    const rpc = createEngineRpcSession<EngineApi>(bundle.url, bundle.clientId, bundle.clientSecret);
    const result = await rpc.deleteGroup(args.engineGroupId, correlationKey);

    if (result.deleted) {
      await ctx.runMutation(internal.chatCommandGroups.deleteFromWebhook, {
        instanceId: args.instanceId,
        engineGroupId: args.engineGroupId,
      });
    }

    return { deleted: result.deleted };
  },
});

/**
 * Add a chatter to a command group in the engine and mirror the membership.
 * The caller has already authorized the instance.
 */
export async function addGroupMemberInEngine(
  ctx: ActionCtx,
  instanceId: Id<"instances">,
  instance: InstanceContext,
  engineGroupId: string,
  username: string
): Promise<{ ok: true }> {
  const normalized = username.trim().toLowerCase();
  const rpc = createEngineRpcSession<EngineApi>(instance.url, instance.clientId, instance.clientSecret);
  const result = await rpc.addUserToGroup(engineGroupId, normalized);

  await ctx.runMutation(internal.chatCommandGroups.addMemberFromWebhook, {
    instanceId,
    engineGroupId,
    username: normalized,
  });

  return result;
}

export const addUserToGroup = action({
  args: {
    instanceId: v.id("instances"),
    engineGroupId: v.string(),
    username: v.string(),
  },
  handler: async (ctx, args): Promise<{ ok: true }> => {
    const bundle = await requireInstanceContext(ctx, args.instanceId);
    return addGroupMemberInEngine(ctx, args.instanceId, bundle, args.engineGroupId, args.username);
  },
});

export const removeUserFromGroup = action({
  args: {
    instanceId: v.id("instances"),
    engineGroupId: v.string(),
    username: v.string(),
  },
  handler: async (ctx, args): Promise<{ ok: true }> => {
    const bundle = await requireInstanceContext(ctx, args.instanceId);
    const username = args.username.trim().toLowerCase();

    const rpc = createEngineRpcSession<EngineApi>(bundle.url, bundle.clientId, bundle.clientSecret);
    const result = await rpc.removeUserFromGroup(args.engineGroupId, username);

    await ctx.runMutation(internal.chatCommandGroups.removeMemberFromWebhook, {
      instanceId: args.instanceId,
      engineGroupId: args.engineGroupId,
      username,
    });

    return result;
  },
});
