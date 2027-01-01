import type { EngineOfferFields } from "@shared/definition-rows";
import { internal } from "../../../_generated/api";
import type { SyncStep, SyncStepContext } from "../steps";

/**
 * actionsStep — full-snapshot reconciliation of engine actions.
 *
 * Calls `getActions()` (no filter = all actions for this application), then
 * forwards the complete set to `internal.engineSyncInternal.reconcileActions`.
 * The engine is the source of truth for which actions are live:
 * `instanceActions` rows whose `actionId` disappears are deleted.
 * `actionDefinitions` rows are only upserted (never deleted) because the
 * catalog is global and an action absent from one instance may still be
 * registered on another.
 */
export const actionsStep: SyncStep = {
  name: "actions",
  run: async ({ ctx, newApi, instanceId }: SyncStepContext) => {
    const api = newApi();
    const raw = await api.getActions();
    const snapshots = (raw ?? []).map((a) => {
      // `returns` is the contract's name; an engine predating that rename still
      // sends the same JSON as `outputSchema`. `sentence` and the offer fields
      // are absent from engines older than them, and from the type package
      // they ship.
      const row = a as typeof a & { type?: string; outputSchema?: string; sentence?: string } & EngineOfferFields;
      return {
        id: row.id,
        name: row.name,
        description: row.description,
        paramsSchema: row.paramsSchema,
        returns: row.returns ?? row.outputSchema,
        projectionKey: row.projectionKey,
        taxonomy: row.taxonomy,
        sentence: row.sentence,
        category: row.category,
        resourceKind: row.resourceKind,
        internal: row.internal,
        lookup: row.lookup,
        alsoOutsideApp: row.alsoOutsideApp,

        icon: row.icon,
        label: row.label,
        handlerType: row.type,
        functionCall: row.call,
        createdByType: row.createdByType,
        createdByRef: row.createdByRef,
      };
    });
    return await ctx.runMutation(internal.engineSyncInternal.reconcileActions, {
      instanceId,
      snapshots,
    });
  },
};
