import type { Doc, Id, TableNames } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/**
 * What removing an organization deletes, table by table.
 *
 * A table is reached through an index whose leading fields name the scope (an
 * account or one of its engines), so a pass reads only the doomed rows. A
 * table with no such index is reached through the parent row that owns it
 * (`children`), or is deleted by its parent's hook (`alsoDeletes`).
 *
 * `accountRemoval.test.ts` walks convex/schema.ts and fails when a table that
 * references an account, an engine or a table listed here is in neither this
 * registry nor `NOT_SWEPT`, so a new table cannot be forgotten.
 */

/** Rows keyed by their parent row, deleted before it. */
export interface ChildRows {
  table: TableNames;
  /** An index whose first field is `field`. */
  index: string;
  /** The child's field that holds the parent's `_id`. */
  field: string;
}

export interface SweepEntry {
  table: TableNames;
  /** An index whose leading fields are the ones `prefix` names, in order. */
  index: string;
  prefix: (scopeId: string) => ReadonlyArray<readonly [string, string]>;
  children?: readonly ChildRows[];
  /** Runs before the row is deleted: for what a delete must also reach that no index finds. */
  beforeDelete?: (ctx: MutationCtx, row: LooseRow) => Promise<void>;
  /** Tables `beforeDelete` deletes from, so coverage knows they are handled. */
  alsoDeletes?: readonly TableNames[];
}

/** A row of a table chosen at run time, so only `_id` is typed. */
export type LooseRow = { _id: Id<TableNames> } & Record<string, unknown>;

const byInstance = (index: string, table: TableNames, extras: Partial<SweepEntry> = {}): SweepEntry => ({
  table,
  index,
  prefix: (id) => [["instanceId", id]],
  ...extras,
});
const byAccount = (index: string, table: TableNames, field = "accountId"): SweepEntry => ({
  table,
  index,
  prefix: (id) => [[field, id]],
});

/** The rows that grant access, deleted first so the people lose it at once. */
export const ACCESS_ENTRIES: readonly SweepEntry[] = [
  byAccount("by_account", "accountMembers"),
  byAccount("by_account", "invitations"),
];

/**
 * Per engine. `instanceMembers` leads for the same reason as the access rows.
 * Deleting a membership also clears the member's default engine when it is
 * this one, so no user's settings point at a removed engine.
 */
export const INSTANCE_ENTRIES: readonly SweepEntry[] = [
  byInstance("by_instance", "instanceMembers", { beforeDelete: clearDefaultEngine }),
  byInstance("by_instance", "instanceLiveState"),
  byInstance("by_instance_session", "streamSessionSummaries"),
  byInstance("by_instance", "engineHeldSlugs"),
  byInstance("by_instance", "companions", {
    children: [
      { table: "companionPresence", index: "by_companion", field: "companionId" },
      { table: "companionEndpoints", index: "by_companion", field: "companionId" },
    ],
  }),
  byInstance("by_instance_module", "companionEndpoints"),
  byInstance("by_instance_module", "moduleSettingProvenance"),
  byInstance("by_instance", "platformLinks"),
  byInstance("by_instance", "chatCommands"),
  byInstance("by_instance", "chatCommandGroups"),
  byInstance("by_group", "chatCommandGroupMembers"),
  byInstance("by_instance", "instanceSetup"),
  byInstance("by_instance", "moduleRepository", {
    beforeDelete: deleteModuleArchive,
    children: [
      { table: "triggerDefinitions", index: "by_module", field: "moduleId" },
      { table: "actionDefinitions", index: "by_module", field: "moduleId" },
      { table: "moduleFunctions", index: "by_module", field: "moduleId" },
      { table: "moduleAssets", index: "by_module", field: "moduleId" },
      { table: "moduleWidgets", index: "by_module", field: "moduleId" },
    ],
  }),
  byInstance("by_instance_module_key", "marketplaceInstalls"),
  byInstance("by_instance_user", "dashboardLayouts"),
  byInstance("by_instance_and_sort_order", "macros"),
  byInstance("by_instance", "macroTriggers"),
  byInstance("by_instance_and_sort_order", "shoutoutQueue"),
  byInstance("by_instance", "shoutoutState"),
  byInstance("by_instance", "dashboardCounters"),
  byInstance("by_instance", "instanceNotes"),
  byInstance("by_instance_user", "dashboardNotes"),
  byInstance("by_instance", "gettingStartedChecklists"),
  byInstance("by_instance_name", "streamInfoPresets"),
  byInstance("by_instance_pinned_at", "pinnedMessages"),
  byInstance("by_instance_occurred_at", "streamHighlights"),
  byInstance("by_instance", "instanceTriggers"),
  byInstance("by_instance", "instanceActions"),
  byInstance("by_instance", "instanceFunctions"),
  byInstance("by_instance", "instanceWidgets"),
  byInstance("by_instance", "starterPackItems"),
  byInstance("by_instance_key", "setupImportItems"),
  byInstance("by_instance", "setupImports"),
  byInstance("by_instance", "workflows"),
  byInstance("by_instance", "engineCapabilities"),
  byInstance("by_instance", "platformAccess"),
  byInstance("by_instance", "workflowGroups"),
  byInstance("by_instance_status", "workflowHealth"),
  byInstance("by_instance", "workflowHealthSyncs"),
  byInstance("by_instance", "moduleIntegrationState"),
  byInstance("by_instance_released", "hostedStorageReservations"),
  byInstance("by_instance", "scenes", {
    children: [
      { table: "sceneSlots", index: "by_scene", field: "sceneId" },
      { table: "alertDescriptors", index: "by_scene", field: "sceneId" },
      { table: "obsSceneConfigs", index: "by_scene", field: "sceneId" },
      { table: "obsCommands", index: "by_scene_and_state", field: "sceneId" },
    ],
  }),
  byInstance("by_instance", "alertCompositions"),
  byInstance("by_instance", "browserSourceKeys"),
  byInstance("by_instance", "moduleResourceInstances"),
  byInstance("by_instance_canonical", "resourceValues"),
  byInstance("by_instance", "alerts"),
  byInstance("by_instance", "engineAlerts"),
  byInstance("by_instance", "workflowRuns", {
    beforeDelete: deleteRunSteps,
    alsoDeletes: ["workflowRunSteps"],
  }),
  byInstance("by_instance", "alertHistory"),
  byInstance("by_instance_correlation", "transientEvents"),
  byInstance("by_instance_envelope", "engineEventReceipts"),
  byInstance("by_instance_received_at", "engineEventLog"),
  byInstance("by_instance", "instanceSync"),
  byInstance("by_instance_recent", "syncRuns"),
  byInstance("by_instance_trigger", "webhookEndpoints"),
  byInstance("by_instance_canonical", "userPageState"),
  byInstance("by_instance_database_created", "userPageDatabaseRecords"),
  byInstance("by_instance_and_submitted_at", "pageSubmissions"),
  byInstance("by_instance", "pageSubmissionQueues"),
  byInstance("by_instance", "userPages", {
    beforeDelete: deleteUserPageRevisions,
    alsoDeletes: ["userPageRevisions"],
  }),
];

/** Per organization, after its engines' rows. */
export const ACCOUNT_ENTRIES: readonly SweepEntry[] = [
  byAccount("by_account", "engineProvisioning"),
  byAccount("by_account", "orgBilling"),
  {
    table: "opsRequests",
    index: "by_key",
    prefix: (id) => [
      ["write", "projection"],
      ["accountId", id],
    ],
  },
];

/** Tables the removal does not delete from, and why. A table that references an account or an engine must appear here or in the registry. */
export const NOT_SWEPT: Readonly<Partial<Record<TableNames, string>>> = {
  accounts: "deleted last, once its engines' rows are gone",
  instances: "deleted last, after the rows that reference them",
  userSettings: "a user's own row; the default engine is cleared when the engine's memberships are deleted",
  referrals: "history of two users; the removed organization's id is cleared instead of deleting the row",
  featureFlags: "operator-owned; the removed organization's and engines' ids are taken out of its rules",
  opsAuditLog: "the operators' record of the removal and of everything done before it",
  notifications:
    "an operator message addressed to the organization; what members already received stays in their inboxes",
  maintenanceEvents: "deduplication ids of maintenance callbacks, swept by the maintenance callback id cleanup",
  pendingWorkflowOperations: "expires on its own; swept by the pending workflow operations cron",
  twitchOAuthState: "a ten-minute sign-in or connect state; swept by the twitch sign-in state cron",
  oauthConnectHandoffs: "one-time handoff that deletes itself when it expires",
};

async function clearDefaultEngine(ctx: MutationCtx, row: LooseRow): Promise<void> {
  const member = row as unknown as Doc<"instanceMembers">;
  const settings = await ctx.db
    .query("userSettings")
    .withIndex("by_user", (q) => q.eq("userId", member.userId))
    .first();
  if (settings !== null && settings.defaultInstanceId === member.instanceId) {
    await ctx.db.patch(settings._id, { defaultInstanceId: undefined });
  }
}

/** The archive of an uploaded module is a file in Convex storage, which no row cascades to. */
async function deleteModuleArchive(ctx: MutationCtx, row: LooseRow): Promise<void> {
  const archiveKey = (row as unknown as Doc<"moduleRepository">).archiveKey;
  if (archiveKey === undefined) {
    return;
  }
  const storageId = ctx.db.system.normalizeId("_storage", archiveKey);
  if (storageId !== null && (await ctx.db.system.get(storageId)) !== null) {
    await ctx.storage.delete(storageId);
  }
}

/** Steps are keyed by the engine's run id, which another engine could reuse, so only this engine's are deleted. */
async function deleteRunSteps(ctx: MutationCtx, row: LooseRow): Promise<void> {
  const run = row as unknown as Doc<"workflowRuns">;
  const steps = await ctx.db
    .query("workflowRunSteps")
    .withIndex("by_run", (q) => q.eq("runId", run.engineRunId))
    .collect();
  for (const step of steps) {
    if (step.instanceId === run.instanceId) {
      await ctx.db.delete(step._id);
    }
  }
}

async function deleteUserPageRevisions(ctx: MutationCtx, row: LooseRow): Promise<void> {
  const page = row as unknown as Doc<"userPages">;
  await ctx.db.delete(page.draftRevisionId);
  if (page.publishedRevisionId !== undefined) {
    await ctx.db.delete(page.publishedRevisionId);
  }
}
