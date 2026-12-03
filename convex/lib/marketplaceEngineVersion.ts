import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";
import { logger } from "../logger";
import { createEngineRpcSession, type EngineApi } from "./engineInstanceUrl";

/** How long browsing waits for the engine to name its release before showing the catalog unfiltered. */
export const ENGINE_RELEASE_TIMEOUT_MS = 3000;

/**
 * The release the engine behind `instanceId` reports (`getEngineInfo().version`),
 * which the marketplace compares against each listing's `minEngineVersion`.
 *
 * Undefined when the engine is not registered or does not answer in time: the
 * catalog is then shown unfiltered rather than not at all, and the engine
 * refuses a listing it cannot run when the streamer installs it.
 */
export async function engineReleaseFor(ctx: ActionCtx, instanceId: Id<"instances">): Promise<string | undefined> {
  const instance = await ctx.runQuery(internal.instances.getInternal, { instanceId });
  if (!instance?.clientId || !instance.clientSecret) {
    return undefined;
  }
  const rpc = createEngineRpcSession<EngineApi>(instance.url, instance.clientId, instance.clientSecret);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const info = await Promise.race([
      rpc.getEngineInfo(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timed out")), ENGINE_RELEASE_TIMEOUT_MS);
      }),
    ]);
    return info.version || undefined;
  } catch (err) {
    logger.warn("marketplace: engine release unknown, not filtering by it", {
      instanceId,
      error: err instanceof Error ? err.message : String(err),
    });
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}
