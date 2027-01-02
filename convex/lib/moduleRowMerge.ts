import { bareModuleKey } from "@shared/module-key";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

type ModuleRow = Doc<"moduleRepository">;

/** Tables whose rows are unique without their `moduleId`, so only the pointer has to move. */
export const REPOINTED_TABLES = [
  "triggerDefinitions",
  "actionDefinitions",
  "moduleWidgets",
  "moduleFunctions",
  "moduleResourceInstances",
] as const;

/**
 * Folds an instance's other rows for the module `survivorId` names into that
 * row. The engine holds one install per module, so once it confirms the
 * survivor, any other row for the same bare key is a version it replaced: an
 * upload records its own row before the engine answers, beside the row of the
 * version it upgrades.
 *
 * Everything the replaced row owns moves to the survivor, because the module is
 * still installed: a cascade delete would take its webhook URLs, settings
 * provenance and resource instances with it.
 *
 * `replaceable` names the statuses that may be folded in. An upload still on
 * its way to the engine never qualifies.
 */
export async function foldReplacedModuleRows(
  ctx: MutationCtx,
  {
    instanceId,
    survivorId,
    moduleKey,
    replaceable,
  }: {
    instanceId: Id<"instances">;
    survivorId: Id<"moduleRepository">;
    moduleKey: string | undefined;
    replaceable: readonly ("installed" | "failed")[];
  }
): Promise<void> {
  const bareKey = bareModuleKey(moduleKey);
  if (!bareKey) {
    return;
  }
  const rows = await ctx.db
    .query("moduleRepository")
    .withIndex("by_instance", (q) => q.eq("instanceId", instanceId))
    .collect();
  for (const row of rows) {
    const replaced =
      row._id !== survivorId &&
      bareModuleKey(row.moduleKey) === bareKey &&
      replaceable.some((status) => status === row.status);
    if (replaced) {
      await foldRow(ctx, row, survivorId);
    }
  }
}

async function foldRow(ctx: MutationCtx, replaced: ModuleRow, survivorId: Id<"moduleRepository">): Promise<void> {
  for (const table of REPOINTED_TABLES) {
    const owned = await ctx.db
      .query(table)
      .withIndex("by_module", (q) => q.eq("moduleId", replaced._id))
      .collect();
    for (const row of owned) {
      await ctx.db.patch(row._id, { moduleId: survivorId });
    }
  }

  // An asset is identified by its module row plus canonicalId, so both rows can
  // hold the same one. The survivor's was registered by the installed version.
  const assets = await ctx.db
    .query("moduleAssets")
    .withIndex("by_module", (q) => q.eq("moduleId", replaced._id))
    .collect();
  for (const asset of assets) {
    const current = await ctx.db
      .query("moduleAssets")
      .withIndex("by_module_canonical", (q) => q.eq("moduleId", survivorId).eq("canonicalId", asset.canonicalId))
      .first();
    if (current) {
      await ctx.db.delete(asset._id);
    } else {
      await ctx.db.patch(asset._id, { moduleId: survivorId });
    }
  }

  const survivor = await ctx.db.get(survivorId);
  if (replaced.archiveKey && replaced.archiveKey !== survivor?.archiveKey) {
    const storageId = ctx.db.system.normalizeId("_storage", replaced.archiveKey);
    if (storageId !== null && (await ctx.db.system.get(storageId)) !== null) {
      await ctx.storage.delete(storageId);
    }
  }
  await ctx.db.delete(replaced._id);
}
