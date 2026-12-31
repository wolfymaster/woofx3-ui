import { actionDefinitionRow, triggerDefinitionRow } from "@shared/definition-rows";
import { bareModuleKey } from "@shared/module-key";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery } from "./_generated/server";
import { reconcileEndpoints } from "./inboundWebhooks";
import { cleanupBatchSize, cleanupBatchSizeArg } from "./lib/cleanupBatch";
import {
  computeNextEligibleAt,
  computeNextEligibleAtAfterError,
  ENGINE_SYNC_CONFIG,
  holdsRunLease,
} from "./lib/engineSync/config";
import { ensureSyncRow, readSyncState } from "./lib/engineSync/syncRow";
import { syncTriggerValidator } from "./lib/engineSync/trigger";
import { resolveProvenance } from "./lib/marketplaceInstallIdentity";
import { recordedProvenance } from "./lib/marketplaceInstallRecords";
import { findModuleRow, loadModuleIdsByBareKey } from "./lib/moduleKey";
import { waitingForField } from "./lib/moduleRemovalFields";
import { foldReplacedModuleRows } from "./lib/moduleRowMerge";
import { deleteSceneAndChildren } from "./lib/sceneCascade";
import { getInstanceMembership } from "./lib/teamAccess";

import { widgetBehaviorKindsValidator } from "./lib/widgetBehaviorKinds";
import { upsertWorkflowGroupFromWebhook, workflowGroupFields } from "./workflowGroups";

/**
 * Reconcile the local `chatCommands` mirror against a full snapshot
 * returned by the engine's `listCommands()`. The engine is the source of
 * truth: every row is upserted by `engineCommandId`; rows whose
 * `engineCommandId` no longer appears in the snapshot are deleted.
 *
 * The engine's `CommandSnapshot` (see `@woofx3/api`) carries the actions the
 * command runs, plus the `visibility`/`groupIds`/`usernames` permission
 * fields — see docs/services/api/chat-commands.md in the woofx3 engine repo.
 */
export const reconcileCommands = internalMutation({
  args: {
    instanceId: v.id("instances"),
    snapshots: v.array(
      v.object({
        engineCommandId: v.string(),
        command: v.string(),
        actions: v.array(v.any()),
        engineWorkflowId: v.string(),
        steps: v.array(v.any()),
        workflowError: v.string(),
        cooldown: v.number(),
        priority: v.number(),
        enabled: v.boolean(),
        visibility: v.union(v.literal("public"), v.literal("restricted")),
        groupIds: v.array(v.string()),
        usernames: v.array(v.string()),
        argumentPattern: v.string(),
        waitingFor: waitingForField,
      })
    ),
  },
  handler: async (ctx, { instanceId, snapshots }) => {
    const now = Date.now();
    const existing = await ctx.db
      .query("chatCommands")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .collect();

    const existingByEngineId = new Map<string, (typeof existing)[number]>();
    for (const row of existing) {
      existingByEngineId.set(row.engineCommandId, row);
    }

    const snapshotIds = new Set(snapshots.map((s) => s.engineCommandId));
    let processed = 0;

    for (const snap of snapshots) {
      const found = existingByEngineId.get(snap.engineCommandId);
      const fields = {
        command: snap.command,
        actions: snap.actions,
        engineWorkflowId: snap.engineWorkflowId || undefined,
        steps: snap.steps,
        workflowError: snap.workflowError || undefined,
        cooldown: snap.cooldown,
        priority: snap.priority,
        enabled: snap.enabled,
        visibility: snap.visibility,
        groupIds: snap.groupIds,
        usernames: snap.usernames,
        argumentPattern: snap.argumentPattern,
        waitingFor: snap.waitingFor,
        updatedAt: now,
      };
      if (found) {
        await ctx.db.patch(found._id, fields);
      } else {
        await ctx.db.insert("chatCommands", {
          instanceId,
          engineCommandId: snap.engineCommandId,
          ...fields,
          createdAt: now,
        });
      }
      processed++;
    }

    // Delete rows whose engineCommandId disappeared from the engine.
    for (const row of existing) {
      if (!snapshotIds.has(row.engineCommandId)) {
        await ctx.db.delete(row._id);
      }
    }

    return { itemsProcessed: processed };
  },
});

/**
 * Reconcile the local `chatCommandGroups` mirror (plus the full
 * `chatCommandGroupMembers` roster per group) against a full snapshot
 * returned by the engine's `listGroups()` + `listGroupMembers(groupId)`.
 * The engine is the source of truth: groups are upserted by
 * `engineGroupId`; groups that disappeared are deleted along with their
 * membership rows. Each group's membership rows are full-replaced (the
 * engine's `listGroupMembers` returns the complete live roster, not a diff).
 */
export const reconcileGroups = internalMutation({
  args: {
    instanceId: v.id("instances"),
    snapshots: v.array(
      v.object({
        engineGroupId: v.string(),
        name: v.string(),
        description: v.string(),
        isBuiltIn: v.optional(v.boolean()),
        engineCreatedAt: v.string(),
        members: v.array(v.string()),
      })
    ),
  },
  handler: async (ctx, { instanceId, snapshots }) => {
    const now = Date.now();
    const existing = await ctx.db
      .query("chatCommandGroups")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .collect();

    const existingByEngineId = new Map<string, (typeof existing)[number]>();
    for (const row of existing) {
      existingByEngineId.set(row.engineGroupId, row);
    }

    const snapshotIds = new Set(snapshots.map((s) => s.engineGroupId));
    let processed = 0;

    for (const snap of snapshots) {
      const found = existingByEngineId.get(snap.engineGroupId);
      const fields = {
        name: snap.name,
        description: snap.description,
        isBuiltIn: snap.isBuiltIn ?? false,
        engineCreatedAt: snap.engineCreatedAt,
        updatedAt: now,
      };
      if (found) {
        await ctx.db.patch(found._id, fields);
      } else {
        await ctx.db.insert("chatCommandGroups", {
          instanceId,
          engineGroupId: snap.engineGroupId,
          ...fields,
          createdAt: now,
        });
      }

      // Full-replace membership for this group.
      const existingMembers = await ctx.db
        .query("chatCommandGroupMembers")
        .withIndex("by_group", (q) => q.eq("instanceId", instanceId).eq("engineGroupId", snap.engineGroupId))
        .collect();
      const existingUsernames = new Set(existingMembers.map((m) => m.username));
      const liveUsernames = new Set(snap.members);

      for (const username of snap.members) {
        if (!existingUsernames.has(username)) {
          await ctx.db.insert("chatCommandGroupMembers", {
            instanceId,
            engineGroupId: snap.engineGroupId,
            username,
          });
        }
      }
      for (const member of existingMembers) {
        if (!liveUsernames.has(member.username)) {
          await ctx.db.delete(member._id);
        }
      }

      processed++;
    }

    // Delete groups (and their membership rows) whose engineGroupId disappeared.
    for (const row of existing) {
      if (!snapshotIds.has(row.engineGroupId)) {
        const orphanMembers = await ctx.db
          .query("chatCommandGroupMembers")
          .withIndex("by_group", (q) => q.eq("instanceId", instanceId).eq("engineGroupId", row.engineGroupId))
          .collect();
        for (const m of orphanMembers) {
          await ctx.db.delete(m._id);
        }
        await ctx.db.delete(row._id);
      }
    }

    return { itemsProcessed: processed };
  },
});

/**
 * Reconcile the local `workflows` mirror against a full snapshot returned
 * by the engine's `getWorkflows()` (paginated). The engine is the source
 * of truth: rows whose `engineWorkflowId` is present in `engineIds` are
 * upserted with the supplied definition/isEnabled; rows with an
 * `engineWorkflowId` that no longer appears are deleted.
 *
 * `engineIds` is passed separately from `upserts` so the caller can
 * declare the full live set even when only a subset is being upserted.
 * In practice they match, but keeping the parameter explicit avoids
 * coupling the deletion check to upsert iteration.
 *
 * A row written after `snapshotStartedAt` is left alone: a webhook echo
 * (a workflow created, or switched on, while the pages were being read) is
 * newer than the snapshot, which would otherwise switch it back off or delete
 * it until the next sync.
 */
export const reconcileWorkflows = internalMutation({
  args: {
    instanceId: v.id("instances"),
    snapshotStartedAt: v.number(),
    engineIds: v.array(v.string()),
    upserts: v.array(
      v.object({
        engineWorkflowId: v.string(),
        definition: v.any(),
        isEnabled: v.boolean(),
        groupIds: v.optional(v.array(v.string())),
        waitingFor: waitingForField,
        projectionKey: v.optional(v.string()),
      })
    ),
  },
  handler: async (ctx, { instanceId, snapshotStartedAt, engineIds, upserts }) => {
    const now = Date.now();

    for (const u of upserts) {
      const existing = await ctx.db
        .query("workflows")
        .withIndex("by_engine_id", (q) => q.eq("instanceId", instanceId).eq("engineWorkflowId", u.engineWorkflowId))
        .first();
      if (existing && existing.updatedAt >= snapshotStartedAt) {
        continue;
      }
      if (existing) {
        await ctx.db.patch(existing._id, {
          definition: u.definition,
          isEnabled: u.isEnabled,
          waitingFor: u.waitingFor,
          ...(u.groupIds === undefined ? {} : { groupIds: u.groupIds }),
          ...(u.projectionKey === undefined ? {} : { projectionKey: u.projectionKey || undefined }),
          updatedAt: now,
        });
      } else {
        await ctx.db.insert("workflows", {
          instanceId,
          engineWorkflowId: u.engineWorkflowId,
          definition: u.definition,
          isEnabled: u.isEnabled,
          groupIds: u.groupIds,
          waitingFor: u.waitingFor,
          projectionKey: u.projectionKey || undefined,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    const liveIds = new Set(engineIds);
    const local = await ctx.db
      .query("workflows")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .collect();
    for (const row of local) {
      if (!liveIds.has(row.engineWorkflowId) && row.updatedAt < snapshotStartedAt) {
        await ctx.db.delete(row._id);
      }
    }

    return { itemsProcessed: upserts.length };
  },
});

/**
 * Reconcile the local `scenes` mirror against a full snapshot returned by
 * the engine's `getScenes()` (paginated). The engine is the source of
 * truth: rows whose `engineSceneId` is present in `engineIds` are upserted
 * with the supplied fields; rows with an `engineSceneId` that no longer
 * appears are deleted. Legacy rows without an `engineSceneId` (created via
 * the older webhook path that keyed by name) are left alone.
 *
 * Presence and names only — never `widgets`. The engine's `getScenes()` wire
 * shape is lossy: it reduces each placed widget to
 * `{ id, type, position, size: { w, h } }`, while the editor stores the full
 * widget JSON (`size: { width, height }`, `widgetCanonicalId`, settings, ...).
 * That full JSON only arrives through the SCENE_CREATED / SCENE_UPDATED
 * webhooks (`scenes.upsertFromWebhook`). Copying the wire shape over it
 * collapsed every widget on the canvas to a 0×0 box on each sync.
 */
export const reconcileScenes = internalMutation({
  args: {
    instanceId: v.id("instances"),
    engineIds: v.array(v.string()),
    upserts: v.array(
      v.object({
        engineSceneId: v.string(),
        name: v.string(),
      })
    ),
  },
  handler: async (ctx, { instanceId, engineIds, upserts }) => {
    const now = Date.now();

    for (const u of upserts) {
      const existing = await ctx.db
        .query("scenes")
        .withIndex("by_engine_scene_id", (q) => q.eq("instanceId", instanceId).eq("engineSceneId", u.engineSceneId))
        .first();
      if (existing) {
        // Bumping updatedAt makes an open editor re-adopt the row, so only write on a real change.
        if (existing.name !== u.name) {
          await ctx.db.patch(existing._id, { name: u.name, updatedAt: now });
        }
      } else {
        // Its SCENE_CREATED webhook never landed. Widgets stay unset rather than
        // lossy until a SCENE_UPDATED delivers the full JSON.
        await ctx.db.insert("scenes", {
          instanceId,
          engineSceneId: u.engineSceneId,
          name: u.name,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    const liveIds = new Set(engineIds);
    const local = await ctx.db
      .query("scenes")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .collect();
    for (const row of local) {
      // A row without an engineSceneId has no counterpart to match against and
      // would otherwise survive every sweep forever, stuck "Syncing" in the UI.
      const orphaned = !row.engineSceneId || !liveIds.has(row.engineSceneId);
      if (orphaned) {
        await deleteSceneAndChildren(ctx, row._id);
      }
    }

    return { itemsProcessed: upserts.length };
  },
});

/**
 * Reconcile `triggerDefinitions` (global UI catalog) and `instanceTriggers`
 * (per-instance enablement) against a full snapshot from `getTriggers()`.
 *
 * `triggerDefinitions` rows are only upserted — never deleted — because the
 * catalog is global and a trigger absent from one instance may still be
 * registered elsewhere.
 *
 * `instanceTriggers` rows for this instance whose `triggerId` no longer
 * appears in the engine snapshot are deleted.
 */
export const reconcileTriggers = internalMutation({
  args: {
    instanceId: v.id("instances"),
    snapshots: v.array(
      v.object({
        id: v.string(),
        name: v.optional(v.string()),
        description: v.optional(v.string()),
        event: v.optional(v.string()),
        configSchema: v.optional(v.string()),
        emits: v.optional(v.string()),
        sentence: v.optional(v.string()),
        category: v.optional(v.string()),
        resourceKind: v.optional(v.string()),
        internal: v.optional(v.boolean()),
        lookup: v.optional(v.boolean()),
        alsoOutsideApp: v.optional(v.boolean()),
        icon: v.optional(v.string()),
        label: v.optional(v.string()),
        allowVariants: v.optional(v.boolean()),
        projectionKey: v.optional(v.string()),
        taxonomy: v.optional(v.array(v.string())),
        createdByType: v.optional(v.string()),
        createdByRef: v.optional(v.string()),
        transport: v.optional(v.string()),
      })
    ),
  },
  handler: async (ctx, { instanceId, snapshots }) => {
    const snapshotIds = new Set(snapshots.map((s) => s.id));
    const moduleIdsByKey = await loadModuleIdsByBareKey(ctx, instanceId);
    let processed = 0;

    for (const snap of snapshots) {
      const moduleId =
        snap.createdByType === "MODULE" ? moduleIdsByKey.get(bareModuleKey(snap.createdByRef) ?? "") : undefined;

      const defRow = triggerDefinitionRow(snap, moduleId);
      const existingDef = await ctx.db
        .query("triggerDefinitions")
        .withIndex("by_slug", (q) => q.eq("slug", defRow.slug))
        .first();
      if (existingDef) {
        await ctx.db.patch(existingDef._id, defRow);
      } else {
        await ctx.db.insert("triggerDefinitions", defRow);
      }

      const existingInst = await ctx.db
        .query("instanceTriggers")
        .withIndex("by_instance_trigger", (q) => q.eq("instanceId", instanceId).eq("triggerId", snap.id))
        .first();
      if (existingInst) {
        if (snap.createdByRef && existingInst.createdByRef !== snap.createdByRef) {
          await ctx.db.patch(existingInst._id, {
            createdByType: snap.createdByType,
            createdByRef: snap.createdByRef,
            projectionKey: snap.projectionKey,
          });
        }
      } else {
        await ctx.db.insert("instanceTriggers", {
          instanceId,
          triggerId: snap.id,
          createdByType: snap.createdByType,
          createdByRef: snap.createdByRef,
          projectionKey: snap.projectionKey,
        });
      }

      processed++;
    }

    await reconcileEndpoints(ctx, instanceId, snapshots);

    // Delete instanceTriggers rows for this instance no longer in the engine snapshot.
    const liveInstRows = await ctx.db
      .query("instanceTriggers")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .collect();
    for (const row of liveInstRows) {
      if (!snapshotIds.has(row.triggerId)) {
        await ctx.db.delete(row._id);
      }
    }

    return { itemsProcessed: processed };
  },
});

/**
 * Reconcile `actionDefinitions` (global UI catalog) and `instanceActions`
 * (per-instance enablement) against a full snapshot from `getActions()`.
 *
 * `actionDefinitions` rows are only upserted — never deleted — because the
 * catalog is global and an action absent from one instance may still be
 * registered on another.
 *
 * `instanceActions` rows for this instance whose `actionId` no longer
 * appears in the engine snapshot are deleted.
 */
export const reconcileActions = internalMutation({
  args: {
    instanceId: v.id("instances"),
    snapshots: v.array(
      v.object({
        id: v.string(),
        name: v.optional(v.string()),
        description: v.optional(v.string()),
        paramsSchema: v.optional(v.string()),
        returns: v.optional(v.string()),
        projectionKey: v.optional(v.string()),
        taxonomy: v.optional(v.array(v.string())),
        sentence: v.optional(v.string()),
        category: v.optional(v.string()),
        resourceKind: v.optional(v.string()),
        internal: v.optional(v.boolean()),
        lookup: v.optional(v.boolean()),
        alsoOutsideApp: v.optional(v.boolean()),
        icon: v.optional(v.string()),
        label: v.optional(v.string()),
        handlerType: v.optional(v.string()),
        functionCall: v.optional(v.string()),
        createdByType: v.optional(v.string()),
        createdByRef: v.optional(v.string()),
      })
    ),
  },
  handler: async (ctx, { instanceId, snapshots }) => {
    const snapshotIds = new Set(snapshots.map((s) => s.id));
    const moduleIdsByKey = await loadModuleIdsByBareKey(ctx, instanceId);
    let processed = 0;

    for (const snap of snapshots) {
      const moduleId =
        snap.createdByType === "MODULE" ? moduleIdsByKey.get(bareModuleKey(snap.createdByRef) ?? "") : undefined;

      const defRow = actionDefinitionRow({ ...snap, type: snap.handlerType, call: snap.functionCall }, moduleId);
      const existingDef = await ctx.db
        .query("actionDefinitions")
        .withIndex("by_slug", (q) => q.eq("slug", defRow.slug))
        .first();
      if (existingDef) {
        await ctx.db.patch(existingDef._id, defRow);
      } else {
        await ctx.db.insert("actionDefinitions", defRow);
      }

      const existingInst = await ctx.db
        .query("instanceActions")
        .withIndex("by_instance_action", (q) => q.eq("instanceId", instanceId).eq("actionId", snap.id))
        .first();
      if (existingInst) {
        if (snap.createdByRef && existingInst.createdByRef !== snap.createdByRef) {
          await ctx.db.patch(existingInst._id, {
            createdByType: snap.createdByType,
            createdByRef: snap.createdByRef,
            projectionKey: snap.projectionKey,
          });
        }
      } else {
        await ctx.db.insert("instanceActions", {
          instanceId,
          actionId: snap.id,
          createdByType: snap.createdByType,
          createdByRef: snap.createdByRef,
          projectionKey: snap.projectionKey,
        });
      }

      processed++;
    }

    const liveInstRows = await ctx.db
      .query("instanceActions")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .collect();
    for (const row of liveInstRows) {
      if (!snapshotIds.has(row.actionId)) {
        await ctx.db.delete(row._id);
      }
    }

    return { itemsProcessed: processed };
  },
});

/**
 * Reconcile the widget definition catalog (`moduleWidgets`) AND per-instance
 * placement (`instanceWidgets`) against a full snapshot from
 * `getAvailableWidgets()`.
 *
 * Definitions are upserted by `widgetId`; `moduleId` is resolved only for
 * module-sourced widgets (built-ins have none and are NOT skipped). Per-instance
 * `instanceWidgets` rows are reconciled for this instance: rows whose `widgetId`
 * disappears from the snapshot are deleted (the engine is source of truth for the
 * instance's placeable set). Definition rows are never deleted here.
 */
export const reconcileWidgets = internalMutation({
  args: {
    instanceId: v.id("instances"),
    snapshots: v.array(
      v.object({
        id: v.string(),
        name: v.string(),
        directory: v.string(),
        description: v.optional(v.string()),
        alertTypes: v.array(v.string()),
        settings: v.array(v.any()),
        surfaces: v.optional(v.array(v.string())),
        hostsSurface: v.optional(v.string()),
        taxonomy: v.optional(v.array(v.string())),
        behaviorKinds: widgetBehaviorKindsValidator,
        createdByType: v.string(),
        createdByRef: v.string(),
      })
    ),
  },
  handler: async (ctx, { instanceId, snapshots }) => {
    const snapshotIds = new Set(snapshots.map((s) => s.id));
    const moduleIdsByKey = await loadModuleIdsByBareKey(ctx, instanceId);
    let processed = 0;

    for (const snap of snapshots) {
      // Resolve moduleId only for module-sourced widgets; built-ins have none.
      const moduleId =
        snap.createdByType === "MODULE" ? moduleIdsByKey.get(bareModuleKey(snap.createdByRef) ?? "") : undefined;

      const defRow = {
        moduleId,
        widgetId: snap.id,
        name: snap.name,
        directory: snap.directory,
        description: snap.description,
        createdByType: snap.createdByType,
        createdByRef: snap.createdByRef,
        alertTypes: snap.alertTypes,
        settings: snap.settings,
        surfaces: snap.surfaces,
        hostsSurface: snap.hostsSurface,
        taxonomy: snap.taxonomy,
        behaviorKinds: snap.behaviorKinds,
      };
      const existingDef = await ctx.db
        .query("moduleWidgets")
        .withIndex("by_widget_id", (q) => q.eq("widgetId", snap.id))
        .first();
      if (existingDef) {
        await ctx.db.patch(existingDef._id, defRow);
      } else {
        await ctx.db.insert("moduleWidgets", { ...defRow, createdAt: Date.now() });
      }

      const existingInst = await ctx.db
        .query("instanceWidgets")
        .withIndex("by_instance_widget", (q) => q.eq("instanceId", instanceId).eq("widgetId", snap.id))
        .first();
      if (!existingInst) {
        await ctx.db.insert("instanceWidgets", {
          instanceId,
          widgetId: snap.id,
          createdByType: snap.createdByType,
          createdByRef: snap.createdByRef,
        });
      } else if (existingInst.createdByRef !== snap.createdByRef) {
        await ctx.db.patch(existingInst._id, {
          createdByType: snap.createdByType,
          createdByRef: snap.createdByRef,
        });
      }

      processed++;
    }

    // Drop instanceWidgets rows for this instance no longer present in the snapshot.
    const liveInstRows = await ctx.db
      .query("instanceWidgets")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .collect();
    for (const row of liveInstRows) {
      if (!snapshotIds.has(row.widgetId)) {
        await ctx.db.delete(row._id);
      }
    }

    return { itemsProcessed: processed };
  },
});

/**
 * Reconcile `moduleResourceInstances` against a full snapshot from the
 * engine's `listAllResourceInstances()`. Self-healing counterpart to
 * `moduleResourceInstances.upsertFromWebhook`/`deleteFromWebhook` — a single
 * per-instance table (unlike widgets' catalog/join split), keyed on
 * `canonicalId`, resolving the owning module the same way the webhook path
 * does (via `moduleKey`, since the engine's own moduleId UUID isn't
 * indexable here).
 */
export const reconcileResourceInstances = internalMutation({
  args: {
    instanceId: v.id("instances"),
    snapshots: v.array(
      v.object({
        id: v.string(),
        moduleId: v.string(),
        moduleName: v.string(),
        kind: v.string(),
        instanceId: v.string(),
        displayName: v.string(),
        canonicalId: v.string(),
        moduleKey: v.string(),
        settings: v.optional(v.any()),
      })
    ),
  },
  handler: async (ctx, { instanceId, snapshots }) => {
    const snapshotCanonicalIds = new Set(snapshots.map((s) => s.canonicalId));
    let processed = 0;

    const modulesForInstance = await ctx.db
      .query("moduleRepository")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .collect();
    const byModuleKey = new Map(modulesForInstance.filter((m) => m.moduleKey).map((m) => [m.moduleKey as string, m]));
    const byName = new Map(modulesForInstance.map((m) => [m.name, m]));

    for (const snap of snapshots) {
      let moduleRecord = snap.moduleKey ? byModuleKey.get(snap.moduleKey) : undefined;
      if (!moduleRecord && snap.moduleKey) {
        const prefix = snap.moduleKey.split(":")[0];
        if (prefix) {
          moduleRecord = modulesForInstance.find((m) => m.moduleKey?.startsWith(`${prefix}:`));
        }
      }
      if (!moduleRecord && snap.moduleName) {
        moduleRecord = byName.get(snap.moduleName);
      }
      if (!moduleRecord) {
        continue;
      }

      const row = {
        instanceId,
        moduleId: moduleRecord._id,
        engineInstanceId: snap.id,
        resourceInstanceId: snap.instanceId,
        moduleName: snap.moduleName,
        kind: snap.kind,
        displayName: snap.displayName,
        canonicalId: snap.canonicalId,
        settings: snap.settings ?? {},
      };

      const existing = await ctx.db
        .query("moduleResourceInstances")
        .withIndex("by_instance_canonical", (q) => q.eq("instanceId", instanceId).eq("canonicalId", snap.canonicalId))
        .first();
      if (existing) {
        await ctx.db.patch(existing._id, row);
      } else {
        await ctx.db.insert("moduleResourceInstances", row);
      }

      processed++;
    }

    // Drop moduleResourceInstances rows for this instance no longer present
    // in the snapshot (deleted on the engine but a delete webhook was missed).
    const liveRows = await ctx.db
      .query("moduleResourceInstances")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .collect();
    for (const row of liveRows) {
      if (!snapshotCanonicalIds.has(row.canonicalId)) {
        await ctx.db.delete(row._id);
      }
    }

    return { itemsProcessed: processed };
  },
});

/**
 * Reconcile the `moduleFunctions` catalog (global) AND `instanceFunctions`
 * (per-instance enablement) against a full snapshot from the engine's
 * `listAvailableFunctions()`. Self-healing counterpart to the
 * MODULE_FUNCTION_REGISTERED/_DEREGISTERED webhooks (convex/moduleFunctions.ts):
 * those give near-instant updates on (de)registration, this step recovers
 * modules whose registration webhook was missed or predates that path.
 *
 * `listAvailableFunctions()` carries `moduleName` but no stable module key/id
 * that maps onto `moduleRepository`, so `moduleId` is resolved by matching
 * `moduleName` against this instance's installed modules — best-effort, and
 * left untouched (falls back to whatever the MODULE_FUNCTION_REGISTERED
 * webhook already resolved) when an existing row already has one.
 *
 * Definition rows are only upserted — never deleted — matching the other
 * catalogs (triggerDefinitions/actionDefinitions/moduleWidgets); only this
 * instance's `instanceFunctions` enablement rows are pruned.
 */
export const reconcileFunctions = internalMutation({
  args: {
    instanceId: v.id("instances"),
    snapshots: v.array(
      v.object({
        engineFunctionId: v.string(),
        moduleName: v.string(),
        manifestId: v.string(),
        name: v.string(),
        runtime: v.string(),
      })
    ),
  },
  handler: async (ctx, { instanceId, snapshots }) => {
    const modulesForInstance = await ctx.db
      .query("moduleRepository")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .collect();
    const moduleIdByName = new Map(modulesForInstance.map((m) => [m.name, m._id]));
    const moduleKeyByName = new Map(modulesForInstance.map((m) => [m.name, m.moduleKey]));

    const snapshotIds = new Set(snapshots.map((s) => s.engineFunctionId));
    let processed = 0;

    for (const snap of snapshots) {
      const existing = await ctx.db
        .query("moduleFunctions")
        .withIndex("by_engine_id", (q) => q.eq("engineFunctionId", snap.engineFunctionId))
        .first();

      const moduleId = existing?.moduleId ?? moduleIdByName.get(snap.moduleName);

      // barkloader's ModuleRegistry resolves the invoke path as
      // `{engine moduleId}:function:{manifestId}`, where the engine moduleId
      // is the manifest's own declared `id` field — NOT this RPC's
      // AvailableFunction.moduleId (a DB row UUID, confirmed wrong against a
      // real engine) and NOT the display-name-based `snap.qualifiedName`
      // this RPC returns. moduleKey (module_manifest.rs::compute_module_key:
      // `{id}:{version}:{hash}`) is built from that same manifest id, so
      // derive it from moduleKey's first segment instead. See
      // docs/services/api/chat-commands.md in the woofx3 engine repo.
      const moduleKey = moduleKeyByName.get(snap.moduleName);
      const engineModuleId = moduleKey?.split(":")[0];
      const fields = {
        moduleId,
        moduleName: snap.moduleName,
        manifestId: snap.manifestId,
        functionName: snap.name,
        qualifiedName: engineModuleId ? `${engineModuleId}:function:${snap.manifestId}` : snap.manifestId,
        runtime: snap.runtime,
      };

      if (existing) {
        await ctx.db.patch(existing._id, fields);
      } else {
        await ctx.db.insert("moduleFunctions", {
          engineFunctionId: snap.engineFunctionId,
          fileName: "",
          entryPoint: "",
          ...fields,
        });
      }

      const existingInst = await ctx.db
        .query("instanceFunctions")
        .withIndex("by_instance_function", (q) =>
          q.eq("instanceId", instanceId).eq("functionId", snap.engineFunctionId)
        )
        .first();
      if (!existingInst) {
        // AvailableFunction (this RPC's response type) carries no
        // projectionKey — that's a webhook-only (FunctionDefinition) field.
        // Leave unset here rather than reuse the invocation-path qualifiedName.
        await ctx.db.insert("instanceFunctions", {
          instanceId,
          functionId: snap.engineFunctionId,
        });
      }

      processed++;
    }

    // Disable instanceFunctions rows for this instance no longer in the engine snapshot.
    const liveInstRows = await ctx.db
      .query("instanceFunctions")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .collect();
    for (const row of liveInstRows) {
      if (!snapshotIds.has(row.functionId)) {
        await ctx.db.delete(row._id);
      }
    }

    return { itemsProcessed: processed };
  },
});

/**
 * Push an instance that cannot be synced (it has no engine credentials yet)
 * out by its sync interval, so the sweep does not pick it up on every tick.
 * Registration starts its own run once credentials exist.
 */
export const deferUnsyncable = internalMutation({
  args: { instanceId: v.id("instances") },
  handler: async (ctx, { instanceId }) => {
    const sync = await ctx.db
      .query("instanceSync")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .first();
    if (!sync) {
      return;
    }
    const now = Date.now();
    await ctx.db.patch(sync._id, {
      nextEligibleAt: computeNextEligibleAt(now, sync.syncIntervalMs, ENGINE_SYNC_CONFIG.jitterMs),
    });
  },
});

/** Fetch the instance bundle needed to open a capnweb session. */
export const getInstanceBundle = internalQuery({
  args: { instanceId: v.id("instances") },
  handler: async (ctx, { instanceId }) => {
    const inst = await ctx.db.get(instanceId);
    if (!inst) {
      return null;
    }
    if (!inst.clientId || !inst.clientSecret) {
      return null;
    }
    return {
      url: inst.url,
      clientId: inst.clientId,
      clientSecret: inst.clientSecret,
      lastEngineActivityAt: inst.lastEngineActivityAt ?? 0,
    };
  },
});

/** Ensure an instanceSync row exists for this instance; return it. */
export const ensureInstanceSyncRow = internalMutation({
  args: { instanceId: v.id("instances") },
  handler: async (ctx, { instanceId }): Promise<Doc<"instanceSync">> => ensureSyncRow(ctx, instanceId),
});

/** The error an abandoned run is closed with. */
export const ABANDONED_RUN_ERROR = "The sync stopped before it finished.";

/**
 * Start a syncRuns row in "running" state and mark instanceSync.status="running".
 *
 * The instance's nextEligibleAt moves to the end of the run's lease, which
 * keeps the sweep off it while the run is alive and hands it back if the run
 * dies without reaching finalizeRun. Earlier runs past their lease are closed
 * as errors, so their "running" status never outlives them.
 */
export const startRun = internalMutation({
  args: {
    instanceId: v.id("instances"),
    trigger: syncTriggerValidator,
  },
  handler: async (ctx, { instanceId, trigger }): Promise<Id<"syncRuns">> => {
    const now = Date.now();
    const sync = await ctx.db
      .query("instanceSync")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .first();
    if (sync) {
      await ctx.db.patch(sync._id, {
        status: "running",
        lastError: "",
        nextEligibleAt: now + ENGINE_SYNC_CONFIG.runLeaseMs,
      });
    }
    const recentRuns = await ctx.db
      .query("syncRuns")
      .withIndex("by_instance_recent", (q) => q.eq("instanceId", instanceId))
      .order("desc")
      .take(5);
    for (const run of recentRuns) {
      if (run.status === "running" && !holdsRunLease(run.startedAt, now)) {
        await ctx.db.patch(run._id, { status: "error", completedAt: now, error: ABANDONED_RUN_ERROR });
      }
    }
    return ctx.db.insert("syncRuns", {
      instanceId,
      trigger,
      status: "running",
      startedAt: now,
      steps: [
        // Must list every step in SYNC_STEPS: updateRunStep patches the entry
        // whose name matches and silently does nothing when there is none, so
        // a step missing here runs but reports neither progress nor failure.
        { name: "engineCapabilities", status: "pending", itemsProcessed: 0 },
        { name: "modules", status: "pending", itemsProcessed: 0 },
        { name: "commands", status: "pending", itemsProcessed: 0 },
        { name: "groups", status: "pending", itemsProcessed: 0 },
        { name: "functions", status: "pending", itemsProcessed: 0 },
        { name: "workflows", status: "pending", itemsProcessed: 0 },
        { name: "workflowGroups", status: "pending", itemsProcessed: 0 },
        { name: "scenes", status: "pending", itemsProcessed: 0 },
        { name: "triggers", status: "pending", itemsProcessed: 0 },
        { name: "actions", status: "pending", itemsProcessed: 0 },
        { name: "widgets", status: "pending", itemsProcessed: 0 },
        { name: "resources", status: "pending", itemsProcessed: 0 },
        { name: "databases", status: "pending", itemsProcessed: 0 },
        { name: "eventQueue", status: "pending", itemsProcessed: 0 },
      ],
    });
  },
});

export const updateRunStep = internalMutation({
  args: {
    runId: v.id("syncRuns"),
    stepName: v.union(
      v.literal("engineCapabilities"),
      v.literal("modules"),
      v.literal("commands"),
      v.literal("groups"),
      v.literal("functions"),
      v.literal("workflows"),
      v.literal("workflowGroups"),
      v.literal("scenes"),
      v.literal("triggers"),
      v.literal("actions"),
      v.literal("widgets"),
      v.literal("resources"),
      v.literal("databases"),
      v.literal("eventQueue")
    ),
    patch: v.object({
      status: v.optional(v.union(v.literal("pending"), v.literal("running"), v.literal("success"), v.literal("error"))),
      itemsProcessed: v.optional(v.number()),
      error: v.optional(v.string()),
      startedAt: v.optional(v.number()),
      completedAt: v.optional(v.number()),
    }),
  },
  handler: async (ctx, { runId, stepName, patch }) => {
    const run = await ctx.db.get(runId);
    if (!run) {
      return;
    }
    const steps = run.steps.map((s) => (s.name === stepName ? { ...s, ...patch } : s));
    await ctx.db.patch(runId, { steps });
  },
});

/** Finalize a run: set syncRuns terminal status + update instanceSync. */
export const finalizeRun = internalMutation({
  args: {
    runId: v.id("syncRuns"),
    instanceId: v.id("instances"),
    status: v.union(v.literal("success"), v.literal("error")),
    error: v.optional(v.string()),
  },
  handler: async (ctx, { runId, instanceId, status, error }) => {
    const now = Date.now();
    const run = await ctx.db.get(runId);
    if (!run) {
      return;
    }
    await ctx.db.patch(runId, {
      status,
      completedAt: now,
      error: error ?? undefined,
    });

    const sync = await ctx.db
      .query("instanceSync")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .first();
    if (!sync) {
      return;
    }
    const durationMs = now - run.startedAt;
    const isSuccess = status === "success";
    const consecutive = isSuccess ? 0 : sync.consecutiveErrorCount + 1;
    const nextEligibleAt = isSuccess
      ? computeNextEligibleAt(now, sync.syncIntervalMs, ENGINE_SYNC_CONFIG.jitterMs)
      : computeNextEligibleAtAfterError(now, sync.syncIntervalMs, consecutive);
    await ctx.db.patch(sync._id, {
      status,
      lastSyncedAt: now,
      lastDurationMs: durationMs,
      consecutiveErrorCount: consecutive,
      lastError: error ?? "",
      nextEligibleAt,
    });
  },
});

/** Returns the syncState + most recent + recent 5 runs for a given instance. */
export const getSyncStateForUser = internalQuery({
  args: { instanceId: v.id("instances"), userId: v.id("users") },
  handler: async (ctx, { instanceId, userId }) => {
    if (!(await getInstanceMembership(ctx, instanceId, userId))) {
      return null;
    }
    return readSyncState(ctx, instanceId, Date.now());
  },
});

/**
 * Delete syncRuns rows older than `runHistoryRetentionMs`. Runs on a daily
 * cron. Each pass deletes at most `runHistoryCleanupBatch` rows so it stays
 * inside Convex per-mutation limits, and a full batch schedules the next pass
 * at once, so the chain ends only when a batch comes back short.
 */
export const cleanupOldRuns = internalMutation({
  args: { batchSize: cleanupBatchSizeArg },
  handler: async (ctx, args) => {
    const batchSize = cleanupBatchSize(args.batchSize, ENGINE_SYNC_CONFIG.runHistoryCleanupBatch);
    const cutoff = Date.now() - ENGINE_SYNC_CONFIG.runHistoryRetentionMs;
    const old = await ctx.db
      .query("syncRuns")
      .withIndex("by_started_at", (q) => q.lt("startedAt", cutoff))
      .take(batchSize);
    for (const r of old) {
      await ctx.db.delete(r._id);
    }
    if (old.length === batchSize) {
      await ctx.scheduler.runAfter(0, internal.engineSyncInternal.cleanupOldRuns, { batchSize: args.batchSize });
    }
    return old.length;
  },
});

/**
 * Reconcile `moduleRepository` against a full snapshot of the modules the
 * engine has installed, manifests included.
 *
 * Self-healing counterpart to the `module.installed` webhook, and the only
 * path that gives a row its manifest. That webhook carries no manifest field,
 * so `processModuleInstalled` writes `{}`; the dashboard upload path was the
 * sole writer of a real one. Every module the engine installs by itself —
 * each bundled module, from barkloader's boot reconciler — therefore had a
 * manifest declaring nothing, or no row at all. `resourceKinds.getForInstance`
 * reads a kind only from that manifest, so its page rendered "not available"
 * for a kind the engine had installed and was serving.
 *
 * Upsert-only, except that a second installed row for a module the snapshot
 * holds is folded into the matched one. A module gone from the engine is torn down by
 * `processModuleDeleted` / `reconcileUninstalledModule`, which also cascade
 * the triggers, actions and widgets hanging off the row. Deleting here would
 * duplicate that with less context, and would race an upload whose `pending`
 * row the engine has not installed yet — that row is absent from the snapshot
 * precisely because the install is still in flight.
 *
 * Ordering: must run before `resources`, which drops any resource instance
 * whose owning module has no row.
 */
export const reconcileModules = internalMutation({
  args: {
    instanceId: v.id("instances"),
    snapshots: v.array(
      v.object({
        name: v.string(),
        version: v.string(),
        moduleId: v.string(),
        moduleKey: v.string(),
        builtIn: v.boolean(),
        manifest: v.any(),
        description: v.string(),
        author: v.string(),
        category: v.string(),
        tags: v.array(v.string()),
        marketplaceListingId: v.optional(v.string()),
        marketplaceEdition: v.optional(v.number()),
      })
    ),
  },
  handler: async (ctx, { instanceId, snapshots }) => {
    // One row per installed module per instance; the same ceiling
    // loadModuleIdsByBareKey reads under.
    const rows = await ctx.db
      .query("moduleRepository")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .take(500);
    const claimed = new Set<string>();
    let processed = 0;

    for (const snap of snapshots) {
      const existing = findModuleRow(rows, snap, claimed);
      if (existing) {
        claimed.add(existing._id);
      }

      // The engine is authoritative for identity and manifest. Catalog text is
      // only filled in, never blanked: a marketplace upload carries a
      // description the manifest itself may not.
      const moduleKey = snap.moduleKey || existing?.moduleKey;
      // An engine that predates install provenance reports none, and neither
      // does one for a module it did not install from a listing; what Convex
      // recorded for the key fills in.
      const provenance = resolveProvenance({
        moduleKey,
        reported: { marketplaceListingId: snap.marketplaceListingId, marketplaceEdition: snap.marketplaceEdition },
        recorded: await recordedProvenance(ctx, instanceId, moduleKey),
        existing,
      });
      const fields = {
        instanceId,
        name: snap.name,
        version: snap.version,
        manifest: snap.manifest,
        status: "installed" as const,
        statusMessage: undefined,
        moduleKey,
        builtIn: snap.builtIn,
        ...provenance,
        description: snap.description || existing?.description || "",
        tags: snap.tags.length > 0 ? snap.tags : (existing?.tags ?? []),
        ...(snap.author ? { author: snap.author } : {}),
        ...(snap.category ? { category: snap.category } : {}),
      };

      if (existing) {
        await ctx.db.patch(existing._id, fields);
        // A row another snapshot describes is not a leftover. A failed row stays
        // too: it is how the user learns an upload was refused while the version
        // before it kept running.
        const bareKey = bareModuleKey(moduleKey);
        if (snapshots.filter((other) => bareModuleKey(other.moduleKey) === bareKey).length === 1) {
          await foldReplacedModuleRows(ctx, {
            instanceId,
            survivorId: existing._id,
            moduleKey,
            replaceable: ["installed"],
          });
        }
      } else {
        // archiveKey stays empty: the engine holds the archive, and nothing
        // reads this field for a module the dashboard did not upload.
        await ctx.db.insert("moduleRepository", { ...fields, archiveKey: "" });
      }
      processed++;
    }

    return { itemsProcessed: processed };
  },
});

/**
 * Reconcile the local `workflowGroups` mirror against the engine's
 * `listWorkflowGroups()`. The engine is the source of truth: groups are
 * upserted by `engineGroupId` and groups it no longer has are deleted. A row
 * written after `snapshotStartedAt` (a webhook or an action's answer) is
 * newer than the snapshot and is left alone.
 */
export const reconcileWorkflowGroups = internalMutation({
  args: {
    instanceId: v.id("instances"),
    snapshotStartedAt: v.number(),
    snapshots: v.array(v.object(workflowGroupFields)),
  },
  handler: async (ctx, { instanceId, snapshotStartedAt, snapshots }) => {
    const local = await ctx.db
      .query("workflowGroups")
      .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
      .collect();
    const localByEngineId = new Map(local.map((row) => [row.engineGroupId, row]));
    for (const snap of snapshots) {
      const found = localByEngineId.get(snap.engineGroupId);
      if (found && found.updatedAt >= snapshotStartedAt) {
        continue;
      }
      await upsertWorkflowGroupFromWebhook(ctx, { instanceId, ...snap });
    }
    const live = new Set(snapshots.map((snap) => snap.engineGroupId));
    for (const row of local) {
      if (!live.has(row.engineGroupId) && row.updatedAt < snapshotStartedAt) {
        await ctx.db.delete(row._id);
      }
    }
    return { itemsProcessed: snapshots.length };
  },
});
